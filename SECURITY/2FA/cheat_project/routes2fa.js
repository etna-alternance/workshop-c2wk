// routes2fa.js
import jwt from 'jsonwebtoken'

import { db } from './db.js'
import { sendToken, readToken } from './auth.js'
import { newSecret, newUri, qrToTerminal, checkCode } from './totp.js'
import { hashCode, newBackupCodes } from './backup.js'

// enrollment, step 1: a secret for the logged user
export const enroll = (req, res) => {
    const user = readToken(req)
    if (!user) {
        return res.sendStatus(401)
    }

    const secret = newSecret()
    const uri = newUri(user.name, secret)

    // not enabled yet, the first code has to prove that the app has the secret
    // if it's already enabled we touch nothing: a stolen cookie must not remove the 2FA
    db.run(`UPDATE users SET totp_secret = ? WHERE name = ? AND totp_enabled = 0`, [secret, user.name], async function (err) {
        if (err) {
            return res.sendStatus(500)
        }
        if (this.changes === 0) {
            return res.sendStatus(409)
        }

        console.log(await qrToTerminal(uri))

        return res.status(200).json({ secret, uri })
    })
}

// enrollment, step 2: the first code, then 2FA is on and we give the backup codes
export const confirm = (req, res) => {
    const user = readToken(req)
    if (!user) {
        return res.sendStatus(401)
    }

    db.get(`SELECT * FROM users WHERE name = ?`, [user.name], async (err, row) => {
        if (err || !row?.totp_secret) {
            return res.sendStatus(400)
        }

        const result = await checkCode(row.totp_secret, req.body?.code || "", 0)
        if (!result.valid) {
            return res.sendStatus(401)
        }

        // the codes are shown once, here, and saved hashed
        const backupCodes = newBackupCodes()

        db.serialize(() => {
            db.run(`UPDATE users SET totp_enabled = 1, totp_last_step = ? WHERE name = ?`, [result.timeStep, user.name])
            db.run(`DELETE FROM backup_codes WHERE name = ?`, [user.name])
            backupCodes.forEach((backupCode) => {
                db.run(`INSERT INTO backup_codes (name, hash) VALUES (?, ?)`, [user.name, hashCode(backupCode)])
            })
        })

        return res.status(200).json({ backupCodes })
    })
}

// step 2: the code (or a backup code) and the temporary token
export const login2fa = (req, res) => {
    const code = req.body?.code || ""
    const backupCode = req.body?.backupCode || ""

    let name
    try {
        const temp = jwt.verify(req.body?.tempToken || "", process.env.JWT_SECRET)
        if (temp.step !== '2fa') {
            return res.sendStatus(401)
        }
        name = temp.name
    } catch (err) {
        return res.sendStatus(401)
    }

    db.get(`SELECT * FROM users WHERE name = ?`, [name], async (err, user) => {
        if (err || !user) {
            return res.sendStatus(500)
        }

        if (backupCode !== "") {
            // the update only touches an unused code, so a code works once
            return db.run(`UPDATE backup_codes SET used = 1 WHERE name = ? AND hash = ? AND used = 0`, [name, hashCode(backupCode)], function (err) {
                if (err || this.changes === 0) {
                    return res.sendStatus(401)
                }

                return sendToken(res, user)
            })
        }

        const result = await checkCode(user.totp_secret, code, user.totp_last_step)
        if (!result.valid) {
            return res.sendStatus(401)
        }

        console.log(`${name} code accepted, step ${result.timeStep}, delta ${result.delta}`)

        db.run(`UPDATE users SET totp_last_step = ? WHERE name = ?`, [result.timeStep, name])

        return sendToken(res, user)
    })
}
