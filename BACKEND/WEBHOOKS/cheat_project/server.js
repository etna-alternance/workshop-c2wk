// server.js
import express from 'express'

const app = express()
const port = process.env.PORT || 8080
const webhookUrl = process.env.WEBHOOK_URL

// Asks Open-Meteo for the coordinates of a city, then for its current weather
async function getWeather(city) {
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`
    const geo = await fetch(geoUrl).then((res) => res.json())
    const place = geo.results?.[0]
    if (!place) return null

    const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,wind_speed_10m`
    const forecast = await fetch(forecastUrl).then((res) => res.json())

    return {
        city: place.name,
        temperature: `${forecast.current.temperature_2m} ${forecast.current_units.temperature_2m}`,
        wind: `${forecast.current.wind_speed_10m} ${forecast.current_units.wind_speed_10m}`,
    }
}

app.get('/weather', async (req, res) => {
    const weather = await getWeather(req.query.city || 'Paris')
    if (!weather) return res.sendStatus(404)
    return res.status(200).json(weather)
})

// Gets the weather and posts it to the webhook, as a Google Chat message
app.post('/weather/send', async (req, res) => {
    const weather = await getWeather(req.query.city || 'Paris')
    if (!weather) return res.sendStatus(404)

    const answer = await fetch(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({
            text: `Weather in ${weather.city}: ${weather.temperature}, wind ${weather.wind}`,
        }),
    })

    if (!answer.ok) {
        const error = await answer.text()
        console.log('the webhook refused our message:', answer.status, error)
        return res.status(502).json({ webhookStatus: answer.status, error })
    }
    return res.status(200).json(weather)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
