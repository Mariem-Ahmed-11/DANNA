import fs from 'node:fs'
import path from 'node:path'
import { parse } from '@babel/parser'

const root = path.resolve('src')
const files = []
function walkDir(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkDir(full)
    else if (/\.jsx$/.test(entry.name)) files.push(full)
  }
}
walkDir(root)

const results = []
for (const file of files) {
  if (file.endsWith('i18n.jsx')) continue
  const code = fs.readFileSync(file, 'utf8')
  const ast = parse(code, { sourceType: 'module', plugins: ['jsx'], errorRecovery: true })
  ;(function walk(node) {
    if (!node || typeof node !== 'object') return
    if (node.type === 'JSXElement' || node.type === 'JSXFragment') {
      const children = node.children || []
      for (let i = 0; i < children.length; i += 1) {
        const child = children[i]
        if (child.type !== 'JSXExpressionContainer') continue
        const prev = children[i - 1]
        const next = children[i + 1]
        const neighborText = (n) => (n?.type === 'JSXText' && n.value.replace(/\s+/g, ' ').trim()) ? n.value.replace(/\s+/g, ' ').trim() : ''
        const before = neighborText(prev)
        const after = neighborText(next)
        if (!before && !after) continue
        if (/^[.,:;!?·|/()\-–—]+$/.test(before) && !after) continue
        const expression = code.slice(child.expression.start, child.expression.end).replace(/\s+/g, ' ').slice(0, 90)
        results.push({
          file: path.relative(root, file),
          line: child.loc?.start.line ?? 0,
          before,
          after,
          expression,
        })
      }
    }
    for (const key of Object.keys(node)) {
      if (['loc', 'start', 'end', 'extra'].includes(key)) continue
      const value = node[key]
      if (Array.isArray(value)) value.forEach(walk)
      else if (value && typeof value === 'object' && value.type) walk(value)
    }
  })(ast)
}

const seen = new Set()
let count = 0
for (const entry of results) {
  const key = `${entry.file}|${entry.line}|${entry.before}|${entry.after}`
  if (seen.has(key)) continue
  seen.add(key)
  count += 1
  console.log(`${entry.file}:${entry.line} before=${JSON.stringify(entry.before)} after=${JSON.stringify(entry.after)} expr=${JSON.stringify(entry.expression)}`)
}
console.log(`\ntotal: ${count}`)
