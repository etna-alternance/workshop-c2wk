// report.mjs
import { readFileSync } from 'node:fs'

const report = JSON.parse(readFileSync(process.argv[2] ?? 'report.json', 'utf8'))

console.log('Accessibility score:', Math.round(report.categories.accessibility.score * 100))

for (const audit of Object.values(report.audits)) {
    if (audit.score === 0) {
        console.log('-', audit.id, '|', audit.title)
        for (const item of audit.details?.items ?? []) {
            console.log('    ', item.node?.selector)
        }
    }
}
