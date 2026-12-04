import fs from 'node:fs'
import { parse } from '@babel/parser'

const file = 'src/i18n.jsx'
const code = fs.readFileSync(file, 'utf8')
const ast = parse(code, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true })

const earlierKeys = new Set()
let completeness = null
;(function walk(node) {
  if (!node || typeof node !== 'object') return
  if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && /arabic/i.test(node.id.name)
    && node.init?.type === 'ObjectExpression') {
    if (node.id.name === 'completenessArabic') {
      completeness = node
    } else {
      for (const prop of node.init.properties) {
        if (prop.type !== 'ObjectProperty') continue
        const key = prop.key.type === 'StringLiteral' ? prop.key.value : prop.key.name
        if (typeof key === 'string') earlierKeys.add(key)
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

if (!completeness) throw new Error('completenessArabic not found')

const removeLines = new Set()
let removed = 0
for (const prop of completeness.init.properties) {
  if (prop.type !== 'ObjectProperty') continue
  const key = prop.key.type === 'StringLiteral' ? prop.key.value : prop.key.name
  if (typeof key === 'string' && earlierKeys.has(key)) {
    removed += 1
    for (let line = prop.loc.start.line; line <= prop.loc.end.line; line += 1) removeLines.add(line)
  }
}

const lines = code.split('\n')
const output = lines.filter((_, index) => !removeLines.has(index + 1)).join('\n')
fs.writeFileSync(file, output)
console.log(`removed ${removed} duplicate entries (${removeLines.size} lines)`)
