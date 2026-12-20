import { t, locale } from './i18n.js'
// Excel XML Spreadsheet 2003. User text is always a string, never a formula.
function cell(value) {
  const text = String(value).replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return `<Cell><Data ss:Type="${typeof value === 'number' ? 'Number' : 'String'}">${text}</Data></Cell>`
}

export function reportXml(rows, stats) {
  const data = [
    [t("תאריך מתוכנן"), t("שעה"), t("תרופה"), t("כמות"), t("יחידה"), t("מצב"), t("סיבה"), t("מועד דיווח")],
    ...rows.map(row => [row.date, row.time, row.medicine, row.quantity, row.unit, t(row.status),
      row.reason ?? '', new Date(row.reportedAt).toLocaleString(locale())]),
    [t("אומדן עמידה"), stats.percent === null ? '—' : stats.percent + '%', t("נלקחו"), stats.taken, t("מועדן הגיע"), stats.due],
  ]
  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
<Worksheet ss:Name="DoseMate"><Table ss:DefaultColumnWidth="130">
${data.map(row => '<Row>' + row.map(cell).join('') + '</Row>').join('')}
</Table></Worksheet></Workbook>`
}

export function downloadReport(rows, stats) {
  const file = new Blob([reportXml(rows, stats)], { type: 'application/xml;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = 'DoseMate.xml'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
