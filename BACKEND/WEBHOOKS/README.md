# Cheat sheet for Webhooks

## Webhooks

### Preamble

A webhook is a way for an application to send information to another one as
soon as something happens, instead of the other one asking again and again. It
is basically a URL: when you send an HTTP `POST` to it, the application that
owns the URL does something with what you sent (shows a message, starts a
build...).

Without it, the other application has to ask "anything new ?" every minute
(polling): 1440 requests a day, almost all of them for nothing, and an event
that is known up to one minute late. With a webhook, the sender calls the URL
once, at the moment it happens. The price: the receiver needs a URL that the
sender can reach, and if the call is missed the event can be lost (some senders
try again, a lot of them don't), so the sender has to check the answer.

In this workshop we will create a little API with `Node.JS` that pulls the
weather of a city from [Open-Meteo](https://open-meteo.com) (no account, no
key), and sends it to a webhook. First to a receiver that we write ourselves, to
understand what a webhook is, then to a Google Chat one.

### Workshop

Let's initialize the Node.JS project and install what we need, in one go:

```shell
npm init -y
npm pkg set type=module
npm i express
```

`npm init -y` creates the `package.json`, `npm pkg set type=module` adds the
`type` field into it to be able to use `import` into our files, and
[Express](https://expressjs.com/) is the only package we need.

>[!WARNING]
>If your folder name has a special character (like the `+` of
>`GRPC+QUIC`), `npm init -y` fails with `Invalid name`. Run it into a
>plainly named folder and copy the `package.json`.

#### Define our own receiver

To understand a webhook, let's be the one who receives it. At the top of the
project let's create a `receiver.js` file, a server with only one route that
prints what it receives:

```js
// receiver.js
import express from 'express'

const app = express()
const port = process.env.PORT || 9000

app.use(express.json())

app.post('/', (req, res) => {
    console.log('received a POST:', req.body)
    return res.sendStatus(200)
})

app.listen(port, () => {
    console.log('receiver started on port', port)
})
```

We've defined here a `POST /` route on the port `9000`, `express.json()` reads
the JSON body and we print it. That's all a webhook receiver is, the URL
`http://localhost:9000/` is now our webhook. Let's launch it:

```shell
node receiver.js
```

```txt
receiver started on port 9000
```

From another terminal, let's be the sender:

```shell
curl -X POST -H "Content-Type: application/json" -d '{"text": "hello webhook"}' http://localhost:9000/
```

```txt
OK
```

And into the terminal of the receiver:

```txt
received a POST: { text: 'hello webhook' }
```

Keep this receiver running, we will use it just after.

#### Pull the weather

Now the sender. Let's look into the [Open-Meteo docs](https://open-meteo.com/en/docs),
the weather API wants coordinates, not a city name:

>The API endpoint /v1/forecast accepts a geographical coordinate

>Geographical WGS84 coordinates of the location.

https://open-meteo.com/en/docs

So we need a first call to find the coordinates of our city, they have a
[geocoding API](https://open-meteo.com/en/docs/geocoding-api) for that:

>Location name or postal code. Append a country or first-level administrative
>area after a comma to narrow the results.

https://open-meteo.com/en/docs/geocoding-api

The endpoint is `https://geocoding-api.open-meteo.com/v1/search`, with the
parameters `name` and `count` (the number of results, we only want the first
one). Let's try it:

```shell
curl "https://geocoding-api.open-meteo.com/v1/search?name=Paris&count=1"
```

```json
{"results":[{"id":2988507,"name":"Paris","latitude":48.85341,"longitude":2.3488,"elevation":42.0,"feature_code":"PPLC","country_code":"FR","admin1_id":3012874,"admin2_id":2968815,"admin3_id":2988506,"admin4_id":6455259,"timezone":"Europe/Paris","population":2138551,"postcodes":["75001","75002","75003","75004","75005","75006","75007","75008","75009","75010","75011","75012","75013","75014","75015","75016","75017","75018","75019","75020"],"country_id":3017382,"country":"France","admin1":"Île-de-France Region","admin2":"Paris Department","admin3":"Paris","admin4":"Paris"}],"generationtime_ms":0.17881393}
```

A lot of text, but we only need `name`, `latitude` and `longitude` of
`results[0]`. The docs of the forecast API say `current` is "a list of weather
variables to get current conditions", so with the example URL of the page
(`https://api.open-meteo.com/v1/forecast?latitude=52.52&longitude=13.41&hourly=temperature_2m`)
and our coordinates, we can build:

```shell
curl "https://api.open-meteo.com/v1/forecast?latitude=48.85341&longitude=2.3488&current=temperature_2m,wind_speed_10m"
```

```json
{"latitude":48.853382,"longitude":2.355208,"generationtime_ms":0.04673004150390625,"utc_offset_seconds":0,"timezone":"GMT","timezone_abbreviation":"GMT","elevation":43.0,"current_units":{"time":"iso8601","interval":"seconds","temperature_2m":"°C","wind_speed_10m":"km/h"},"current":{"time":"2026-12-09T15:45","interval":900,"temperature_2m":11.8,"wind_speed_10m":12.4}}
```

Much more simple to read, the values we want are into `current`, and the units
into `current_units`.

>[!NOTE]
>Open-Meteo is free without a key for non-commercial use, it's written into the
>"Usage licence" of the doc page, so don't put this API into a product.

Let's put all of this into a `server.js`, an API with a route that answers the
weather of the city given into the query (`/weather?city=Paris`), Paris if none:

```js
// server.js
import express from 'express'

const app = express()
const port = process.env.PORT || 8080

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

app.listen(port, () => {
    console.log('server started on port', port)
})
```

We've defined here `getWeather`, the two calls we just did with `curl`, and
`fetch` is already into Node so nothing more to install. `encodeURIComponent`
is there for the cities with a space or an accent. Let's launch it:

```shell
node server.js
```

```txt
server started on port 8080
```

And check it from another terminal:

```shell
curl "http://localhost:8080/weather?city=Lyon"
```

```txt
{"city":"Lyon","temperature":"3.3 °C","wind":"3 km/h"}
```

#### Send it to our receiver

Now the webhook part. The URL of the webhook is a configuration, not code, so
let's put it into a `.env` file:

```shell
echo 'WEBHOOK_URL=http://localhost:9000/' > .env
echo -e 'node_modules\n.env' > .gitignore
```

>[!WARNING]
>A webhook URL is a secret, anyone who has it can post into your space, so
>**NEVER** commit the `.env` file, that's what the `.gitignore` is for.

We read it with `process.env.WEBHOOK_URL`, and we add a route that gets the
weather and posts it, `POST /weather/send`, into `server.js`:

```js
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
```

The `fetch` with `method: 'POST'` is the sender side of a webhook, a JSON body
with a `text` field. The `if (!answer.ok)` part is for later, when the
webhook will refuse us, we'll see it just after. Let's stop the API with
`CTRL+C` and relaunch it, this time reading the `.env` (a `node` option since
the version 20.6, no package needed):

```shell
node --env-file=.env server.js
```

And send the weather of Paris:

```shell
curl -X POST "http://localhost:8080/weather/send?city=Paris"
```

```txt
{"city":"Paris","temperature":"11.8 °C","wind":"12.4 km/h"}
```

The receiver prints our message:

```txt
received a POST: { text: 'Weather in Paris: 11.8 °C, wind 12.4 km/h' }
```

That's a webhook, our API did a `POST` to a URL, and whoever owns the URL
decides what to do with it. Look at the terminal of the receiver: between
our `curl` calls it printed nothing and asked nothing, it only woke up for the
one `POST` that we sent. To get the same with polling, it would have had to
call our API every minute, forever. Now the same code can talk to any webhook,
we only change the URL.

#### Google Chat webhook

Is it possible to create a Google Chat webhook ? Yes, tho not with every
account, let's read the [Google doc](https://developers.google.com/workspace/chat/quickstart/webhooks)
(Send messages to Google Chat with incoming webhooks), in the prerequisites:

>A Business or Enterprise Google Workspace account with access to Google Chat.
>
>Your Google Workspace organization must let users add and use incoming
>webhooks.

https://developers.google.com/workspace/chat/quickstart/webhooks

So a personal `@gmail.com` account can't, you need a Google Workspace one
(Business or Enterprise), where the administrator allows the webhooks. Then to
create it:

>In a browser, open Chat. Webhooks aren't configurable from the Chat mobile
>app.

>Go to the space, open Apps & integrations, and click Add webhooks. Enter a name
>and avatar URL, then click Save. To copy the webhook URL, click More, and then
>click Copy link.

https://developers.google.com/workspace/chat/quickstart/webhooks

The URL looks like this, and it's the one we put into our `.env`:

```txt
https://chat.googleapis.com/v1/spaces/SPACE_ID/messages?key=KEY&token=TOKEN
```

>The webhook URL contains two parameters: key, a common value shared between
>webhooks, and token which is a unique value that must be kept secret.

>Don't share your webhook URL online, such as in a public code repository, as
>this compromises its security.

https://developers.google.com/workspace/chat/quickstart/webhooks

And the message, it's what we already send: an HTTP `POST` with the header
`Content-Type: application/json; charset=UTF-8` and a JSON body with a `text`
field. Our code is already ready, nothing to change !

>[!NOTE]
>This part was written from the doc and not run, we have no Google
>Workspace account to test with. Everything under here is tested against a
>fake that answers like the doc says, plus a real call to Google with a wrong
>URL.

Let's write that fake Chat, a server on the port `9001` that accepts the
message only if the `key` and `token` are the ones it knows:

```js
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
```

```shell
node fake-chat.js
```

Let's stop our API with `CTRL+C`, change the `.env` to the URL of the fake
(same shape as the Google one, same `key` and `token` parameters):

```shell
echo 'WEBHOOK_URL=http://localhost:9001/v1/spaces/AAAA/messages?key=FAKEKEY&token=FAKETOKEN' > .env
node --env-file=.env server.js
```

```shell
curl -X POST "http://localhost:8080/weather/send?city=Lyon"
```

```txt
{"city":"Lyon","temperature":"3.3 °C","wind":"3 km/h"}
```

And the fake prints:

```txt
fake chat message: Weather in Lyon: 3.3 °C, wind 3 km/h
```

#### When the webhook says no

Let's make it fail, the same way it will when someone regenerates the webhook or
makes a typo into the URL. Stop the API, put a wrong token into the `.env`:

```shell
echo 'WEBHOOK_URL=http://localhost:9001/v1/spaces/AAAA/messages?key=FAKEKEY&token=WRONG' > .env
node --env-file=.env server.js
```

```shell
curl -X POST "http://localhost:8080/weather/send?city=Lyon"
```

```txt
{"webhookStatus":400,"error":"{\"error\":{\"code\":400,\"message\":\"API key not valid. Please pass a valid API key.\",\"status\":\"INVALID_ARGUMENT\"}}"}
```

Our API answers `502 Bad Gateway` (the other server, not us, is the problem),
with the status and the message of the webhook, and the same line is printed
into the terminal of the API. Without the `if (!answer.ok)`, we would say "all
good" while nothing was sent.

That was our fake, the real Google does the same. Let's call it with a wrong
URL (it needs no account to say no). Stop the API again, then:

```shell
echo 'WEBHOOK_URL=https://chat.googleapis.com/v1/spaces/AAAAAAAAAAA/messages?key=AAAAAAAAAAAAAAAA&token=wrongtoken' > .env
node --env-file=.env server.js
```

```shell
curl -X POST "http://localhost:8080/weather/send?city=Lyon"
```

```txt
{"webhookStatus":400,"error":"{\n  \"error\": {\n    \"code\": 400,\n    \"message\": \"API key not valid. Please pass a valid API key.\",\n    \"status\": \"INVALID_ARGUMENT\",\n    \"details\": [\n      {\n        \"@type\": \"type.googleapis.com/google.rpc.ErrorInfo\",\n        \"reason\": \"API_KEY_INVALID\",\n        \"domain\": \"googleapis.com\",\n        \"metadata\": {\n          \"service\": \"chat.googleapis.com\"\n        }\n      },\n      {\n        \"@type\": \"type.googleapis.com/google.rpc.LocalizedMessage\",\n        \"locale\": \"en-US\",\n        \"message\": \"API key not valid. Please pass a valid API key.\"\n      }\n    ]\n  }\n}\n"}
```

Same `400`, same message, Google only adds more details. So we know our code
handles the answer of the real one.

#### Send it every morning

A webhook is triggered by something, here a `POST` on our route. If you want
the weather every morning, the simplest is to let [cron](../../INFRASTRUCTURE/CRONJOB/README.md)
do the `curl` for you, every day at 8:00 for example:

```txt
0 8 * * * curl -s -X POST "http://localhost:8080/weather/send?city=Paris"
```

#### Use your real webhook

If you have a Workspace account, create the webhook with the doc steps above,
put your own URL into the `.env`, and launch it !

```shell
node --env-file=.env server.js
```

```shell
curl -X POST "http://localhost:8080/weather/send?city=Paris"
```
