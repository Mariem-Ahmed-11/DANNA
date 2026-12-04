import fs from 'node:fs'
import { parse } from '@babel/parser'

const code = fs.readFileSync('src/i18n.jsx', 'utf8')
const ast = parse(code, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true })
const entries = []
;(function walk(node) {
  if (!node || typeof node !== 'object') return
  if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && /arabic/i.test(node.id.name)
    && node.init?.type === 'ObjectExpression') {
    for (const prop of node.init.properties) {
      if (prop.type !== 'ObjectProperty') continue
      const key = prop.key.type === 'StringLiteral' ? prop.key.value : prop.key.name
      const value = prop.value.type === 'StringLiteral' ? prop.value.value : null
      if (typeof key === 'string' && typeof value === 'string') {
        entries.push({ key, value, object: node.id.name, line: prop.loc?.start.line })
      }
    }
  }
  for (const k of Object.keys(node)) {
    if (['loc', 'start', 'end', 'extra'].includes(k)) continue
    const v = node[k]
    if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object' && v.type) walk(v)
  }
})(ast)

const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',')
const problems = []
for (const entry of entries) {
  const source = placeholders(entry.key)
  const target = placeholders(entry.value)
  if (source !== target) {
    problems.push(`${entry.object}:${entry.line} ${JSON.stringify(entry.key)} -> ${JSON.stringify(entry.value)} (source: ${source || 'none'}, target: ${target || 'none'})`)
  }
}

const arabicEntries = entries.filter((e) => /[\u0600-\u06FF]/.test(e.value))
const noArabic = entries.filter((e) => !/[\u0600-\u06FF]/.test(e.value) && /[A-Za-z]/.test(e.value))
console.log(`dictionary entries: ${entries.length}`)
console.log(`with Arabic: ${arabicEntries.length}`)
console.log(`without Arabic (brand/technical): ${noArabic.length}`)
for (const entry of noArabic) console.log(`  no-arabic ${entry.object}:${entry.line} ${JSON.stringify(entry.key)} -> ${JSON.stringify(entry.value)}`)
console.log(`\nplaceholder mismatches: ${problems.length}`)
for (const problem of problems) console.log(problem)
