// fake-chat.js
// Answers like the Google Chat webhook: 200 with the message if the key and
// the token are the ones we know, a 400 error otherwise
import express from 'express'

const app = express()
const port = process.env.PORT || 9001

app.use(express.json())

app.post('/v1/spaces/:space/messages', (req, res) => {
    if (req.query.key !== 'FAKEKEY' || req.query.token !== 'FAKETOKEN') {
        return res.status(400).json({
            error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' },
        })
    }
    console.log('fake chat message:', req.body.text)
    return res.status(200).json({ name: `spaces/${req.params.space}/messages/FAKE`, text: req.body.text })
})

app.listen(port, () => {
    console.log('fake chat started on port', port)
})
