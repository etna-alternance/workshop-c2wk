import jwt from 'jsonwebtoken'

import { db } from './db.js'

export const register = (req, res) => {
    const name = req.body?.name || "default_name"
    const role = req.body?.role || "default_role"

    db.run(`INSERT INTO users (name, role) VALUES (?, ?)`, [name, role], (err) => {
        if (err) {
            return res.sendStatus(500)
        }

        console.log(`${name} with role ${role} registered`)

        return res.sendStatus(200)
    })
}

export const login = (req, res) => {
    const name = req.body?.name || "default_name"

    db.get(`SELECT * FROM users WHERE name = ?`, [name], (err, user) => {
        if (err) {
            return res.sendStatus(500)
        }
        if (!user) {
            return res.sendStatus(404)
        }

        const token = jwt.sign({ name: user.name, role: user.role }, process.env.JWT_SECRET, { expiresIn: '1h' })

        res.cookie('token', token, { httpOnly: true })

        return res.status(200).json(user)
    })
}

export const getRole = (req, res) => {
    const token = req.cookies?.token || ""

    if (token === "") {
        return res.sendStatus(401)
    }

    try {
        const user = jwt.verify(token, process.env.JWT_SECRET)

        return res.status(200).json({ name: user.name, role: user.role })
    } catch (err) {
        console.log(err.name, err.message)

        return res.sendStatus(401)
    }
}
