// index.js
import jwt from 'jsonwebtoken'

import { db } from './db.js'
import { hashPassword, checkPassword, sendToken, readToken } from './auth.js'

export const register = (req, res) => {
    const name = req.body?.name || "default_name"
    const role = req.body?.role || "default_role"
    const password = req.body?.password || "default_password"

    db.run(`INSERT INTO users (name, role, password) VALUES (?, ?, ?)`, [name, role, hashPassword(password)], (err) => {
        if (err) {
            return res.sendStatus(500)
        }

        console.log(`${name} with role ${role} registered`)

        return res.sendStatus(200)
    })
}

// step 1: the password
export const login = (req, res) => {
    const name = req.body?.name || "default_name"
    const password = req.body?.password || "default_password"

    db.get(`SELECT * FROM users WHERE name = ?`, [name], (err, user) => {
        if (err) {
            return res.sendStatus(500)
        }
        if (!user || !checkPassword(password, user.password)) {
            return res.sendStatus(401)
        }
        if (!user.totp_enabled) {
            return sendToken(res, user)
        }

        // 2FA is on: only a temporary token, that is good for the 2FA step and nothing else
        const tempToken = jwt.sign({ name: user.name, step: '2fa' }, process.env.JWT_SECRET, { expiresIn: '5m' })

        return res.status(200).json({ twoFactor: true, tempToken })
    })
}

export const getRole = (req, res) => {
    const user = readToken(req)

    if (!user) {
        return res.sendStatus(401)
    }

    return res.status(200).json({ name: user.name, role: user.role })
}
