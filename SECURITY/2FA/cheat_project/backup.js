// backup.js
import crypto from 'crypto'

// a backup code is 32 random hex chars, the database only keeps its hash
export const hashCode = (code) => crypto.createHash('sha256').update(code).digest('hex')

export const newBackupCodes = (count = 8) => {
    return Array.from({ length: count }, () => crypto.randomBytes(16).toString('hex'))
}
