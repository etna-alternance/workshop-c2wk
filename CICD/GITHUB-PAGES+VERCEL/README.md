# Cheat sheet for GitHub Pages & Vercel

## GitHub Pages

### Preamble

[GitHub Pages](https://pages.github.com/) is a static web hosting service
offered by GitHub, it takes the HTML, CSS and JavaScript files of a repository
and serves them as a website, without any server to manage.

Static means the server only sends files as they are, there is no code that
runs on it, no database, no API. A portfolio fits.

Why not rent a server ? To put a page online by ourselves we would need a
machine that stays on, a web server installed on it, a domain name and a
certificate, and then we have to keep all of this up to date for a page that
changes twice a year. With GitHub Pages we `git push` and the page is online
on `https`, for free. The price: only static files, a public repository (on the
free plan), and the url is a subfolder of `github.io`.

In this workshop we will create a portfolio of one page, an `index.html` and a
`style.css`, and put it online at `https://<your-name>.github.io/portfolio/`.

### Workshop

Create a `portfolio` folder and initialize git into it:

```shell
mkdir portfolio
cd portfolio
git init -b main
```

#### Define the portfolio

At the top of the project let's create an `index.html` file and fill it with
our page:

```html
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>John Doe</title>
    <link rel="stylesheet" href="style.css">
</head>
<body>
    <h1>John Doe</h1>
    <p>Student at ETNA, I build websites and APIs.</p>

    <h2>Projects</h2>
    <ul>
        <li><a href="https://github.com/john-doe/portfolio">Portfolio</a>, this website</li>
    </ul>

    <h2>Contact</h2>
    <p><a href="https://github.com/john-doe">GitHub</a></p>
</body>
</html>
```

Put your own name and your own links, you can modify as you want, it's your
portfolio.

>[!WARNING]
>Write `href="style.css"` and not `href="/style.css"`. The `/` at the start
>means "from the root of the domain", it works on your machine, tho on GitHub
>Pages our site lives into `/portfolio/`, so the browser would ask
>`https://<your-name>.github.io/style.css`, get a `404` and show the page
>without any style.

The `<meta name="viewport" ...>` line is here so the page is not zoomed out
on a phone, we will not overexplain it, but every page that you put online
should have it.

Then a `style.css` file next to it:

```css
body {
    max-width: 600px;
    margin: 40px auto;
    padding: 0 20px;
    font-family: sans-serif;
    line-height: 1.6;
}

h1 {
    color: #2563eb;
}

a {
    color: #2563eb;
}
```

Nothing fancy, the text is centered in a column and the title and the links are
blue, so we will easily see if the style is loaded or not.

#### Check it locally

If you double click on `index.html` the browser opens it as a file, and that's
not how a website is served. Let's launch a small server instead, Python has
one built in:

```shell
python3 -m http.server 8080
```

```txt
Serving HTTP on 0.0.0.0 port 8080 (http://0.0.0.0:8080/) ...
```

Open http://localhost:8080, the title is blue, everything works. Stop the
server with `CTRL+C`.

#### Push it on GitHub

Create an empty repository on GitHub named `portfolio` (without README), it
must be public, GitHub Pages is free only for public repositories. Then push
the project into it, replace the url by yours:

```shell
git add .
git commit -m "add: portfolio"
git remote add origin git@github.com:<your-name>/portfolio.git
git push -u origin main
```

>[!NOTE]
>The url starting with `git@` needs an SSH key on your GitHub account. If you
>don't have one (`Permission denied (publickey)`), follow
>[this page](https://docs.github.com/en/authentication/connecting-to-github-with-ssh).
>
>And if `git commit` answers `Author identity unknown`, tell git who you are
>with `git config --global user.name "<your-name>"` and
>`git config --global user.email "<your-email>"`, then commit again.

>[!WARNING]
>Everything that you push into this repository will be online, and the GitHub
>documentation is clear about it:
>
>> GitHub Pages sites are publicly available on the internet, even if the
>> repository for the site is private
>
>https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site
>
>So **NEVER** put into it your phone number, your address, or any `.env` file.

#### Publish the site

The code is on GitHub, tho it's not a website yet, we have to tell GitHub which
branch to serve. Let's look into the
[GitHub Pages documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site),
into the "Publishing from a branch" part:

> Under your repository name, click Settings.
>
> In the "Code, planning, and automation" section of the sidebar, click Pages.
>
> Under "Build and deployment", under "Source", select Deploy from a branch.
>
> Under "Build and deployment", use the branch dropdown menu and select a
> publishing source.

So into your repository: `Settings` > `Pages`, the source stays on
`Deploy from a branch`, and for the branch we select `main` with the folder
`/ (root)`, because our `index.html` is at the top of the repository. Then
`Save`.

Now open the `Actions` tab of your repository, there is a workflow that we
never wrote: `pages build and deployment`. GitHub uses its own CI to publish
the site, it passes our files through [Jekyll](https://jekyllrb.com/) (a static
site generator), and as our files are already HTML they come out as they are.

After a minute or so, go back into `Settings` > `Pages`, the url of your site
is at the top of the page. Open it, the title is blue.

>[!NOTE]
>If you name your repository `<your-name>.github.io`, it becomes your user site
>and it's served at the root, `https://<your-name>.github.io`. Only one per
>account, keep it for your real portfolio.

---
## Vercel

### Preamble

[Vercel](https://vercel.com/) is a cloud platform to deploy websites, the
company behind the [Next.js](https://nextjs.org/) framework. It's connected to
the git repository, builds the site if there is something to build, and serves
it all around the world.

Same job as GitHub Pages for us, with one big difference: every branch gets its
own url, so you can see a change online before it reaches the real site. With
GitHub Pages the only version online is the real one, so a typo or a broken
layout is seen by the visitors first. The price: one more account to manage,
and the site depends on a company that can change its free plan.

In this workshop we will put the same portfolio on Vercel, at the root of a
`vercel.app` domain, then add a project on a branch, look at it on its preview
url, and merge it.

### Workshop

I'm using the previous part of this workshop, so the portfolio is already on
GitHub into the `portfolio` repository.

#### Import the project

Let's look into the
[getting started page](https://vercel.com/docs/getting-started-with-vercel) of
Vercel, go down to the part about the dashboard, it fits in one sentence:

> connect your GitHub, GitLab, or Bitbucket account, select a repo, and click
> Deploy.
>
>https://vercel.com/docs/getting-started-with-vercel

Go to https://vercel.com/new and sign up with your GitHub account, Vercel asks
to install its GitHub app, you can give it access only to the `portfolio`
repository. Then click on `Import` next to `portfolio`.

You land on the configuration of the project, the only field that we look at is
the `Framework Preset`: we have no framework, so we select `Other`. There is
nothing to build either, our files are served as they are. Click on `Deploy`.

After a few seconds Vercel gives you the url of your site, something like
`https://portfolio-<something>.vercel.app`. Open it, the title is blue.

The interesting part is the url: there is no `/portfolio` into it, the site is
at the root of the domain.

#### Production and preview

Let's look at what Vercel does on each push, into the
[environments page](https://vercel.com/docs/deployments/environments):

> By default, pushing or merging changes into your production branch (commonly
> `main`) triggers a production deployment.

> By default, Vercel creates a preview deployment when you:
> - Push a commit to a branch that is not your production branch (commonly `main`)
> - Create a pull request (PR) on GitHub, GitLab, Bitbucket, or Origin
>
>https://vercel.com/docs/deployments/environments

We can easily see that `main` is the real site, the production, and any other
branch is a preview. Let's add a project to our portfolio on a new branch:

```shell
git checkout -b add-project
```

Here is the whole list of projects into the `index.html` after the change:

```html
    <h2>Projects</h2>
    <ul>
        <li><a href="https://github.com/john-doe/portfolio">Portfolio</a>, this website</li>
        <li><a href="https://github.com/john-doe/cicd">CI/CD</a>, a small API tested on every push</li>
    </ul>
```

Put one of your own projects, then push the branch:

```shell
git add .
git commit -m "add: cicd project"
git push -u origin add-project
```

On GitHub, open a pull request from `add-project` into `main`, after a few
seconds Vercel writes a comment into it with the link of the preview. Open it,
the new project is there.

>[!NOTE]
>The preview is only for you: somebody else who opens the link has to log in on
>Vercel. To show it, you can create a
>[shareable link](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/sharable-links),
>only one for the whole account with the free plan.

Now open your production url, the new project is not there: nothing changed
for the people who visit your portfolio, and GitHub Pages didn't move either,
it only serves `main`.

And if the preview looks good, just merge it !

```shell
git checkout main
git merge add-project
git push
```
