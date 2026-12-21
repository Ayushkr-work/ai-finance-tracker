'use strict';

/**
 * Phase 4: real PDF monthly report via pdfkit (pure JS, works on
 * Windows/macOS/Linux, no native deps). Returns a Buffer.
 * Helvetica has no ₹ glyph, so amounts use "Rs." in the PDF.
 */

const PDFDocument = require('pdfkit');
const { num } = require('./finance');
const { formatINR } = require('./assistant');

const COLORS = {
  deep: '#0D47A1',
  primary: '#2196F3',
  soft: '#E3F2FD',
  border: '#C7E0F5',
  ink: '#0D2137',
  muted: '#546E85',
  positive: '#15803D',
  negative: '#B42318',
  white: '#FFFFFF',
};

function inr(value) {
  return formatINR(value).replace(/₹/g, 'Rs. ');
}

function signedInr(row) {
  return `${row.type === 'income' ? '+' : '-'}${inr(row.amount)}`;
}

/**
 * data: { month_label, user_name, income, spent, no_spend_days,
 *         story: {headline, paragraphs}, top_categories:
 *         [{category, amount, percent}], budgets:
 *         [{category_name, spent, limit, state}], goals:
 *         [{title, current_amount, target_amount, progress_percent, status}],
 *         transactions: [{transaction_date, category_name, note, type, amount}] }
 */
function generateMonthlyPdf(data) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = doc.page.margins.left;
    const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
    const bottom = () => doc.page.height - doc.page.margins.bottom;

    const ensureSpace = (needed) => {
      if (doc.y + needed > bottom()) doc.addPage();
    };

    const sectionTitle = (title) => {
      ensureSpace(44);
      doc.moveDown(1.1);
      doc.fillColor(COLORS.deep).font('Helvetica-Bold').fontSize(13).text(title, left, doc.y);
      const y = doc.y + 4;
      doc.strokeColor(COLORS.soft).lineWidth(2).moveTo(left, y).lineTo(left + width, y).stroke();
      doc.y = y + 10;
      doc.fillColor(COLORS.ink).font('Helvetica').fontSize(10);
    };

    const tableHeader = (cols) => {
      ensureSpace(30);
      const y = doc.y;
      doc.roundedRect(left, y, width, 20, 4).fill(COLORS.soft);
      doc.fillColor(COLORS.deep).font('Helvetica-Bold').fontSize(9);
      cols.forEach((c) => doc.text(c.label, c.x, y + 6, { width: c.w, align: c.align || 'left' }));
      doc.y = y + 24;
      doc.fillColor(COLORS.ink).font('Helvetica').fontSize(9.5);
    };

    const tableRow = (cols, values, opts = {}) => {
      const heights = values.map((v, i) => doc.heightOfString(String(v), { width: cols[i].w - 6 }));
      const h = Math.max(16, Math.max(...heights) + 6);
      ensureSpace(h + 4);
      const y = doc.y;
      if (opts.zebra) doc.rect(left, y - 2, width, h).fill('#F2F9FE');
      values.forEach((v, i) => {
        doc.fillColor(opts.colors && opts.colors[i] ? opts.colors[i] : COLORS.ink)
          .font(opts.bold && opts.bold[i] ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(9.5)
          .text(String(v), cols[i].x + (cols[i].align === 'right' ? 0 : 2), y + 1, {
            width: cols[i].w - 4, align: cols[i].align || 'left',
          });
      });
      doc.y = y + h;
      doc.strokeColor('#EAF4FD').lineWidth(0.7).moveTo(left, doc.y).lineTo(left + width, doc.y).stroke();
      doc.y += 3;
    };

    // ---- Header band ----
    const bandY = doc.y;
    doc.roundedRect(left, bandY, width, 74, 10).fill(COLORS.deep);
    doc.fillColor(COLORS.white).font('Helvetica-Bold').fontSize(20)
      .text(`Money report — ${data.month_label}`, left + 18, bandY + 14, { width: width - 36 });
    doc.font('Helvetica').fontSize(10.5).fillColor('#BBDEFB')
      .text(
        `AI Finance Tracker${data.user_name ? `  •  ${data.user_name}` : ''}  •  Generated ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`,
        left + 18, bandY + 44, { width: width - 36 },
      );
    doc.y = bandY + 90;

    // ---- Summary cards ----
    const saved = num(data.income) - num(data.spent);
    const cards = [
      { label: 'Income', value: inr(data.income), color: COLORS.positive },
      { label: 'Spent', value: inr(data.spent), color: COLORS.ink },
      { label: 'Saved', value: inr(saved), color: saved >= 0 ? COLORS.positive : COLORS.negative },
      { label: 'No-spend days', value: String(data.no_spend_days ?? 0), color: COLORS.deep },
    ];
    const gap = 10;
    const cardW = (width - gap * (cards.length - 1)) / cards.length;
    const cardY = doc.y;
    cards.forEach((card, i) => {
      const x = left + i * (cardW + gap);
      doc.roundedRect(x, cardY, cardW, 56, 8).fillAndStroke('#F2F9FE', COLORS.border);
      doc.fillColor(COLORS.muted).font('Helvetica').fontSize(9).text(card.label, x + 12, cardY + 10);
      doc.fillColor(card.color).font('Helvetica-Bold').fontSize(14)
        .text(card.value, x + 12, cardY + 26, { width: cardW - 20 });
    });
    doc.y = cardY + 66;

    // ---- Money story ----
    if (data.story && (data.story.headline || (data.story.paragraphs || []).length)) {
      sectionTitle('Your month in words');
      if (data.story.headline) {
        doc.font('Helvetica-Bold').fontSize(11).fillColor(COLORS.ink)
          .text(data.story.headline, left, doc.y, { width });
        doc.moveDown(0.4);
      }
      doc.font('Helvetica').fontSize(10).fillColor(COLORS.ink);
      (data.story.paragraphs || []).forEach((p) => {
        ensureSpace(30);
        doc.text(p, left, doc.y, { width, lineGap: 3 });
        doc.moveDown(0.4);
      });
    }

    // ---- Spending by category ----
    sectionTitle('Spending by category');
    const cats = data.top_categories || [];
    if (!cats.length) {
      doc.fillColor(COLORS.muted).text('No spending recorded this month.', left, doc.y);
      doc.moveDown(0.6);
    } else {
      const cols = [
        { label: 'Category', x: left, w: width * 0.42 },
        { label: 'Share', x: left + width * 0.42, w: width * 0.2 },
        { label: 'Amount', x: left + width * 0.72, w: width * 0.28, align: 'right' },
      ];
      tableHeader(cols);
      const maxAmount = Math.max(...cats.map((c) => num(c.amount)), 1);
      cats.forEach((c, i) => {
        const yBefore = doc.y;
        tableRow(cols, [c.category, `${Math.round(c.percent)}%`, inr(c.amount)], { zebra: i % 2 === 1 });
        // proportion bar under the share column
        const barW = (cols[1].w - 14) * (num(c.amount) / maxAmount);
        doc.roundedRect(cols[1].x + 2, yBefore + 13, Math.max(3, barW), 3.5, 1.5).fill(COLORS.primary);
      });
    }

    // ---- Budgets ----
    const budgets = data.budgets || [];
    if (budgets.length) {
      sectionTitle('Budgets');
      const cols = [
        { label: 'Category', x: left, w: width * 0.4 },
        { label: 'Spent', x: left + width * 0.4, w: width * 0.22, align: 'right' },
        { label: 'Limit', x: left + width * 0.62, w: width * 0.2, align: 'right' },
        { label: 'State', x: left + width * 0.84, w: width * 0.16, align: 'right' },
      ];
      tableHeader(cols);
      budgets.forEach((b, i) => {
        const state = String(b.state || '').replace(/_/g, ' ');
        tableRow(cols, [b.category_name, inr(b.spent), inr(b.limit), state], {
          zebra: i % 2 === 1,
          colors: [null, null, null, b.state === 'overspent' ? COLORS.negative : b.state === 'warning' ? '#9A5B08' : COLORS.positive],
        });
      });
    }

    // ---- Goals ----
    const goals = data.goals || [];
    if (goals.length) {
      sectionTitle('Savings goals');
      const cols = [
        { label: 'Goal', x: left, w: width * 0.4 },
        { label: 'Saved', x: left + width * 0.4, w: width * 0.22, align: 'right' },
        { label: 'Target', x: left + width * 0.62, w: width * 0.2, align: 'right' },
        { label: 'Progress', x: left + width * 0.84, w: width * 0.16, align: 'right' },
      ];
      tableHeader(cols);
      goals.forEach((g, i) => {
        tableRow(cols, [
          g.title, inr(g.current_amount), inr(g.target_amount),
          `${Math.round(num(g.progress_percent))}%`,
        ], { zebra: i % 2 === 1 });
      });
    }

    // ---- Top transactions ----
    const txs = [...(data.transactions || [])]
      .sort((a, b) => num(b.amount) - num(a.amount))
      .slice(0, 20);
    sectionTitle('Largest transactions');
    if (!txs.length) {
      doc.fillColor(COLORS.muted).text('No transactions this month.', left, doc.y);
      doc.moveDown(0.6);
    } else {
      const cols = [
        { label: 'Date', x: left, w: width * 0.17 },
        { label: 'Note', x: left + width * 0.17, w: width * 0.41 },
        { label: 'Category', x: left + width * 0.58, w: width * 0.2 },
        { label: 'Amount', x: left + width * 0.78, w: width * 0.22, align: 'right' },
      ];
      tableHeader(cols);
      txs.forEach((t, i) => {
        tableRow(cols, [
          String(t.transaction_date).slice(0, 10),
          t.note || '—',
          t.category_name || 'Uncategorized',
          signedInr(t),
        ], {
          zebra: i % 2 === 1,
          colors: [null, null, null, t.type === 'income' ? COLORS.positive : COLORS.ink],
        });
      });
      const total = (data.transactions || []).length;
      if (total > txs.length) {
        doc.moveDown(0.4).fillColor(COLORS.muted).fontSize(9)
          .text(`Showing the ${txs.length} largest of ${total} transactions. Export CSV for the full list.`, left, doc.y);
      }
    }

    // ---- Footer with page numbers ----
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      doc.switchToPage(i);
      doc.fillColor(COLORS.muted).font('Helvetica').fontSize(8.5)
        .text(
          `AI Finance Tracker — ${data.month_label}  •  Page ${i - range.start + 1} of ${range.count}`,
          left, doc.page.height - 36, { width, align: 'center' },
        );
    }

    doc.end();
  });
}

module.exports = { generateMonthlyPdf, inr };
