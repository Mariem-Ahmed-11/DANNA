import fs from 'node:fs'

const files = [
  'src/App.jsx',
  'src/pages/Login.jsx',
  'src/pages/ForgotPassword.jsx',
  'src/pages/ResetPassword.jsx',
  'src/pages/RegisterHospital.jsx',
]

const replacements = [
  ["t('ضنى · Neonatal Care')", "t('DANNA · Neonatal Care')"],
  ["t('DANNA · ضنى · Neonatal Care Management')", "t('DANNA · Neonatal Care Management')"],
  ["t('DANNA (ضنى) neonatal-care logo')", "t('DANNA neonatal-care logo')"],
  ["<small>ضنى · {t('Neonatal Care')}</small>", "<small>{t('DANNA · Neonatal Care')}</small>"],
]

for (const file of files) {
  let content = fs.readFileSync(file, 'utf8')
  for (const [from, to] of replacements) {
    content = content.split(from).join(to)
  }
  fs.writeFileSync(file, content)
  console.log(`updated ${file}`)
}
