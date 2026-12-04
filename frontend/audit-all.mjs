import fs from 'node:fs'
import path from 'node:path'
import { parse } from '@babel/parser'

const root = path.resolve('src')
const files = []
function walkDir(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walkDir(full)
    else if (/\.(jsx?|mjs)$/.test(entry.name)) files.push(full)
  }
}
walkDir(root)

function parseFile(file) {
  return parse(fs.readFileSync(file, 'utf8'), { sourceType: 'module', plugins: ['jsx'], errorRecovery: true })
}
function staticKeyName(node) {
  if (!node) return null
  if (node.type === 'StringLiteral') return node.value
  if (node.type === 'Identifier') return node.name
  return null
}

const dictKeys = new Set()
for (const file of files.filter((f) => f.endsWith('i18n.jsx'))) {
  const ast = parseFile(file)
  ;(function walk(node) {
    if (!node || typeof node !== 'object') return
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && /arabic/i.test(node.id.name)
      && node.init?.type === 'ObjectExpression') {
      for (const prop of node.init.properties) {
        if (prop.type === 'ObjectProperty') {
          const key = staticKeyName(prop.key)
          if (key) dictKeys.add(key)
        }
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

function translateTemplate(value) {
  for (const source of dictKeys) {
    if (!source.includes('{')) continue
    const patternSource = source.split(/(\{\w+\})/).map((part) => /^\{\w+\}$/.test(part)
      ? '(.+?)'
      : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('')
    if (new RegExp(`^${patternSource}$`).test(value)) return true
  }
  return false
}

const technical = (v) => {
  if (!/[A-Za-z\u0600-\u06FF]/.test(v)) return true
  if (/^[a-z0-9_\-.:/$#@]+$/i.test(v) && !v.includes(' ')) return true
  if (/^[A-Z0-9_]+$/.test(v)) return true
  if (/^(https?:|mailto:|tel:|\/|#|\.)/.test(v)) return true
  if (/^[\d\s.,:%+\-–—/()\\]+$/.test(v)) return true
  if (/^[MmLlHhVvCcSsQqTtAaZz][\d\s.,\-MmLlHhVvCcSsQqTtAaZz]*$/.test(v)) return true
  if (/^[a-z]+(\.[a-z]+)+$/i.test(v)) return true
  if (/\b(css|jsx?|json|svg|png|jpe?g|webp|php|html|sqlite)\b/i.test(v) && !v.includes(' ')) return true
  if (/^(GET|POST|PATCH|PUT|DELETE|HEAD|OPTIONS|Content-Type|Accept|Bearer)$/i.test(v)) return true
  return false
}

const seen = new Set()
const missing = []
for (const file of files) {
  if (file.endsWith('i18n.jsx')) continue
  const ast = parseFile(file)
  ;(function walk(node) {
    if (!node || typeof node !== 'object') return
    let value = null
    if (node.type === 'StringLiteral') value = node.value
    if (node.type === 'JSXText') value = node.value
    if (node.type === 'TemplateElement') value = node.value.cooked ?? node.value.raw
    if (typeof value === 'string') {
      const cleaned = value.replace(/\s+/g, ' ').trim()
      if (cleaned && !technical(cleaned) && !dictKeys.has(cleaned) && !translateTemplate(cleaned)) {
        const key = `${cleaned}|${file}|${node.loc?.start.line}`
        if (!seen.has(key)) {
          seen.add(key)
          missing.push({ value: cleaned, file: path.relative(root, file), line: node.loc?.start.line ?? 0 })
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
}

missing.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)
console.log(`missing optional strings: ${missing.length}`)
for (const entry of missing) console.log(`${entry.file}:${entry.line} ${JSON.stringify(entry.value)}`)
