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

const byKey = new Map()
for (const entry of entries) {
  if (!byKey.has(entry.key)) byKey.set(entry.key, [])
  byKey.get(entry.key).push(entry)
}
let duplicateCount = 0
let conflictCount = 0
for (const [key, list] of byKey) {
  if (list.length > 1) {
    duplicateCount += 1
    const values = new Set(list.map((e) => e.value))
    if (values.size > 1) {
      conflictCount += 1
      console.log(`CONFLICT ${JSON.stringify(key)}`)
      for (const entry of list) console.log(`  ${entry.object}:${entry.line} ${JSON.stringify(entry.value)}`)
    }
  }
}
console.log(`\nduplicate keys: ${duplicateCount}`)
console.log(`conflicting duplicates: ${conflictCount}`)
