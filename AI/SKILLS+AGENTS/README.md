# Cheat sheet for Skills & Agents

## Skills

### Preamble

[Agent Skills](https://agentskills.io) are a lightweight, open format to give
new capabilities to an AI agent: a skill is a folder with a `SKILL.md` file
inside, that holds a name, a description and instructions, and sometimes
scripts and documentation next to it.

The format was created by [Anthropic](https://www.anthropic.com/) for Claude,
then released as an open standard, so the same folder works today into Claude
Code, Codex, Gemini CLI, Cursor, GitHub Copilot and a lot of other agents.

Why it exists: an agent is good in general, tho it doesn't know your
conventions or your tools. Without skills you paste the same instructions in
each conversation, or you put everything into one big file that is always
loaded, and the model pays (and gets lost) for text that has nothing to do with
the task. A skill is loaded only when the task needs it. The price is that the
agent decides alone when to use it, so the `description` must be good, and
that a skill can come with scripts that run on your machine. And a rule that is
needed all the time doesn't need a skill, its place is into the file that is
always loaded.

In this workshop we will dissect the `pdf` skill of Anthropic, write our own
`commit-message` skill, then write a small Python script that does what an
agent does at startup with all its skills. No AI is needed for this part.

### Workshop

Anthropic publishes its own skills into a public repository, let's clone it:

```shell
git clone https://github.com/anthropics/skills anthropic-skills
```

The `skills` folder has one folder per skill (`docx`, `pdf`, `pptx`,
`skill-creator`, `xlsx`...), and a `template` folder is an empty skill to start
from. The interesting part is that `docx`, `pdf`, `pptx` and `xlsx` are not
toys, as the `README.md` says:

> We've also included the document creation & editing skills that power
> Claude's document capabilities under the hood

https://github.com/anthropics/skills#about-this-repository

#### Dissect a native skill

Let's open the `pdf` skill:

```tree
anthropic-skills/skills/pdf
├── FORMS.md                    # how to fill a PDF form, step by step
├── LICENSE.txt
├── REFERENCE.md                # advanced usage, JavaScript libraries, troubleshooting
├── scripts                     # python scripts that the agent runs
│   ├── check_fillable_fields.py
│   ├── extract_form_field_info.py
│   ├── fill_fillable_fields.py
│   └── ...                     # 8 scripts in total
└── SKILL.md                    # the only required file
```

And let's see how big it is:

```shell
wc -l anthropic-skills/skills/pdf/*.md
```

```txt
  294 anthropic-skills/skills/pdf/FORMS.md
  612 anthropic-skills/skills/pdf/REFERENCE.md
  314 anthropic-skills/skills/pdf/SKILL.md
 1220 total
```

It's a really long long file, so let's only look into its first lines:

```shell
head -20 anthropic-skills/skills/pdf/SKILL.md
```

````markdown
---
name: pdf
description: Use this skill whenever the user wants to do anything with PDF files. This includes reading or extracting text/tables from PDFs, combining or merging multiple PDFs into one, splitting PDFs apart, rotating pages, adding watermarks, creating new PDFs, filling PDF forms, encrypting/decrypting PDFs, extracting images, and OCR on scanned PDFs to make them searchable. If the user mentions a .pdf file or asks to produce one, use this skill.
license: Complete terms in LICENSE.txt
---

# PDF Processing Guide

## Overview

This guide covers essential PDF processing operations using Python libraries and command-line tools. For advanced features, JavaScript libraries, and detailed examples, see REFERENCE.md. If you need to fill out a PDF form, read FORMS.md and follow its instructions.

## Quick Start

```python
from pypdf import PdfReader, PdfWriter

# Read a PDF
reader = PdfReader("document.pdf")
print(f"Pages: {len(reader.pages)}")
````

And it goes on like this for 300 lines, keep your calm, it's only recipes:
how to merge, split, rotate, extract tables... with `pypdf`, `pdfplumber`,
`reportlab`, `qpdf`. Let's remove all the recipes and keep the skeleton:

```markdown
---
name: pdf
description: Use this skill whenever the user wants to do anything with PDF files. [...] If the user mentions a .pdf file or asks to produce one, use this skill.
license: Complete terms in LICENSE.txt
---

# PDF Processing Guide

## Overview

[...] For advanced features, JavaScript libraries, and detailed examples, see REFERENCE.md. If you need to fill out a PDF form, read FORMS.md and follow its instructions.

## Next Steps

- For advanced pypdfium2 usage, see REFERENCE.md
- For JavaScript libraries (pdf-lib), see REFERENCE.md
- If you need to fill out a PDF form, follow the instructions in FORMS.md
- For troubleshooting guides, see REFERENCE.md
```

Much more simple to read, so here the first part, between the two `---`, is
the frontmatter, written in [YAML](https://yaml.org/):

- `name: pdf`, the name of the skill, same as its folder.
- `description: ...`, what the skill does and, the most important, when to use
  it. It's not written for a human, it's written for the model, that's why it
  insists ("whenever", "anything", "If the user mentions a .pdf file").
- `license: ...`, optional, here pointing to the `LICENSE.txt` file.

Then the rest is plain Markdown, the instructions that the agent follows, with
no imposed format. Keep in mind the sentences pointing to `REFERENCE.md` and
`FORMS.md`, the agent reads those files only if the task needs them.

The `pdf` skill also has a `scripts` folder, for example
`scripts/check_fillable_fields.py`, a script of a few lines that tells if a PDF
form can be filled. The agent doesn't read this file, it runs it, and only the
printed line comes back to it. A script is something the model would otherwise
rewrite each time, so it's cheaper and more reliable to give it a ready one.

>[!WARNING]
>A skill can come with scripts that the agent will run on your machine, with
>your rights. **NEVER** install a skill that you didn't read.

#### Progressive disclosure

So a skill is split into 3 levels, let's look into the
[specification](https://agentskills.io/specification), at the
"Progressive disclosure" part:

> 1. **Metadata** (\~100 tokens): The `name` and `description` fields are
> loaded at startup for all skills
> 2. **Instructions** (\< 5000 tokens recommended): The full `SKILL.md` body is
> loaded when the skill is activated
> 3. **Resources** (as needed): Files (e.g. those in `scripts/`, `references/`,
> or `assets/`) are loaded only when required
>
> Keep your main `SKILL.md` under 500 lines. Move detailed reference material
> to separate files.

https://agentskills.io/specification#progressive-disclosure

With this in mind, here is the `pdf` skill seen by an agent:

```txt
level 1, always       name + description        5 lines of frontmatter
level 2, when needed  SKILL.md body             314 lines
level 3, when needed  FORMS.md, REFERENCE.md    906 lines
                      scripts/*.py              run, never read
```

An agent can have 50 skills installed and only pay for 50 descriptions, the
rest stays on the disk until a task asks for it.

#### Our own skill

Now we will create a skill that writes our git commit messages with our own
convention, like `add: adding the login route.` Anthropic gives a template
skill, let's start from it:

```shell
mkdir skills
cp -r anthropic-skills/template skills/commit-message
cat skills/commit-message/SKILL.md
```

```markdown
---
name: template-skill
description: Replace with description of the skill and when Claude should use it.
---

# Insert instructions below
```

Pretty straight forward, we change the name, the description and the
instructions, here is the whole `skills/commit-message/SKILL.md`:

```markdown
---
name: commit-message
description: Write a git commit message for the staged changes, following the team convention (add, fix, chore, docs). Use it whenever the user asks for a commit message, wants to commit, or asks to describe the staged changes.
---

# Commit message

1. Run `git diff --staged` to see what is going to be committed.
2. Pick one type:
   - `add`: a new feature, file or page
   - `fix`: a bug fix
   - `chore`: configuration, dependencies, cleaning
   - `docs`: documentation only
3. Write one line, `type: what changed`, in lowercase, under 72 characters,
   ending with a dot.
4. Answer with the message only, in a code block.

## Examples

- `add: adding the login route.`
- `fix: wrong port into the compose file.`
- `docs: adding the install part of the readme.`
```

>[!WARNING]
>Don't write the format into the description (`<type>: <what changed>`), the
>description is YAML and the validator below stops on it with
>`Invalid YAML in frontmatter: mapping values are not allowed here` (a `:`
>followed by a space is a new key), and it refuses `<` and `>` anyway. The
>description says when to use the skill, the format goes into the instructions.

We've defined here a skill with one level 1 (the description, with the words
the user will type: "commit message", "commit", "staged") and one level 2 (the
steps), our skill is small enough to not need a level 3. The `skill-creator`
skill comes with a validator, `quick_validate.py`, into its `scripts` folder.
It needs [PyYAML](https://pypi.org/project/PyYAML/), so we run it through
[uv](https://docs.astral.sh/uv/):

```shell
uv run --with pyyaml python anthropic-skills/skills/skill-creator/scripts/quick_validate.py skills/commit-message
```

>[!NOTE]
>`uv` is a Python runner, install it from the
>[uv documentation](https://docs.astral.sh/uv/). It fetches PyYAML on the fly.
>Without it, `pip install pyyaml` then `python` instead of `uv run --with
>pyyaml python` does the same.

```txt
Skill is valid!
```

>[!WARNING]
>The validator doesn't check that the `name` is the same as the folder name,
>tho the specification requires it, and some agents will refuse the skill.

>[!NOTE]
>This folder is all you need: you can put it into `.claude/skills/` for Claude
>Code (we will do it later), or give it to any agent of the
>[client showcase](https://agentskills.io/clients).

#### What the agent sees at startup

We know the theory of level 1, let's measure it. At the top of the project
let's create a `list_skills.py` file that does what an agent does when it
starts: find every `SKILL.md` and keep only the name and the description:

```python
# list_skills.py
# What an agent does at startup: find every SKILL.md and keep only the
# name and the description of its frontmatter, the rest is not read.
import sys
from pathlib import Path

import yaml

for folder in sys.argv[1:]:
    for skill_md in sorted(Path(folder).glob("*/SKILL.md")):
        frontmatter = skill_md.read_text().split("---")[1]
        meta = yaml.safe_load(frontmatter)
        description = " ".join(meta["description"].split())
        print(f"- {meta['name']}: {description}")
```

We take every folder given in argument, we look for a `SKILL.md` into each of
its sub-folders, we read the text between the first two `---` as YAML, and we
print one line per skill. Let's launch it on the Anthropic skills and on ours:

```shell
uv run --with pyyaml python list_skills.py anthropic-skills/skills skills
```

```txt
- academy-guide: Stop and check this skill before finishing any reply to a question about how to use Claude or a Claude product [...]
- algorithmic-art: Creating algorithmic art using p5.js with seeded randomness and interactive parameter exploration. [...]
[...]
- pdf: Use this skill whenever the user wants to do anything with PDF files. [...]
[...]
- xlsx: Use this skill any time a spreadsheet file is the primary input or output. [...]
- commit-message: Write a git commit message for the staged changes, following the team convention (add, fix, chore, docs). Use it whenever the user asks for a commit message, wants to commit, or asks to describe the staged changes.
```

This list is what goes into the system prompt of the model, and it's the only
thing the model knows about the skills when you send your first message. Let's
compare the sizes:

```shell
uv run --with pyyaml python list_skills.py anthropic-skills/skills skills | wc -c
cat anthropic-skills/skills/*/SKILL.md skills/*/SKILL.md | wc -c
du -sh anthropic-skills/skills
```

```txt
9970
308659
14M	anthropic-skills/skills
```

This is the benefit of the skills: 10 KB always loaded, 300 KB of `SKILL.md`
loaded one at a time when a task needs it, and 14 MB of references, scripts and
assets that are read or run only on demand (your numbers may be higher, their
repository is growing). With one big file that is always loaded, the 300 KB
would be into every conversation.

---
## Agents

### Preamble

An AI agent is a model that can act: it receives a task, and instead of only
answering with text, it uses tools (read a file, run a command, edit a file...)
until the task is done. The documentation of
[Claude Code](https://code.claude.com/docs/en/how-claude-code-works) says it
in one sentence:

> The agentic loop is powered by two components: models that reason and tools
> that act.

https://code.claude.com/docs/en/how-claude-code-works#the-agentic-loop

A subagent is an agent started by another agent, for a side task, with its own
context, its own instructions and its own tools.

Why: a review, a search into 40 files or a long log fill the context of the
main agent with things it will not reference again, and the more is into the
context, the more it costs and the more the model gets lost. A subagent does
this work on its side and gives back only a summary. The price is more tokens
in total, and the main agent only sees the summary, not the details.

In this workshop we will see how the loop works and where the skills plug into
it, write a `code-reviewer` subagent, then launch our skill and our subagent
into a small agent in Python, with a fake model so nobody needs an account. And
if you have a Claude account that can run Claude Code, we will run them with a
real one.

### Workshop

#### The agent loop

This is not a real program (we will write it just after), tho it's the whole
idea of an agent in a few lines of Python:

```python
# not a real program, just the idea
messages = [system_prompt, user_prompt]          # system_prompt holds the list of skills

while True:
    answer = model(messages, tools)              # the model reads everything and answers
    if answer.is_text:                           # no tool asked: the task is finished
        print(answer.text)
        break
    result = run_tool(answer.tool, answer.input) # the program runs the tool: Read, Bash, Edit...
    messages += [answer, result]                 # and gives the result back to the model
```

The model never runs anything itself, it only answers "I want to call `Bash`
with `git diff --staged`", the program around it (Claude Code here, the doc
calls it the harness) runs it and puts the result into the `messages`. And
everything into `messages` is the context: the more you put into it, the more
it costs and the more the model gets lost.

So now, where are the skills into this loop ?

```txt
level 1   system_prompt                 the list printed by list_skills.py
level 2   a tool call                   the model asks for the SKILL.md, its body lands into messages
level 3   other tool calls              Read FORMS.md, Bash python scripts/check_fillable_fields.py
```

A skill is nothing more than text that comes into `messages` at the right
moment. Anthropic's article about skills describes exactly this with the `pdf`
skill:

> Claude triggers the PDF skill by invoking a Bash tool to read the contents of
> `pdf/SKILL.md`

https://www.anthropic.com/engineering/equipping-agents-for-the-real-world-with-agent-skills

Claude Code has a dedicated tool for it, named `Skill`, we will see it later.

#### What is a subagent

Let's look into the
[subagents documentation](https://code.claude.com/docs/en/sub-agents) of Claude
Code:

> Use one when a side task would flood your main conversation with search
> results, logs, or file contents you won't reference again: the subagent does
> that work in its own context and returns only the summary.

https://code.claude.com/docs/en/sub-agents

Into our loop, a subagent is just one more tool, named `Agent` in Claude Code,
and running this tool means starting another loop with a new and empty
context, and only its last text comes back to the main agent.

Keep in mind the difference: a skill adds instructions into the current
context, a subagent opens a new context and gives back only a summary. The
files it read, the commands it ran, all of this stays into its own context.

#### Define a subagent

Claude Code reads the subagents from `.claude/agents/<name>.md` into your
project (or `~/.claude/agents/` for all your projects). Let's take the example
of the documentation:

```markdown
---
name: code-reviewer
description: Reviews code for quality and best practices
tools: Read, Glob, Grep
model: sonnet
---

You are a code reviewer. When invoked, analyze the code and provide
specific, actionable feedback on quality, security, and best practices.
```

> The frontmatter defines the subagent's metadata and configuration. The body
> becomes the system prompt that guides the subagent's behavior.

https://code.claude.com/docs/en/sub-agents#write-subagent-files

Same as a skill, a frontmatter and a body. This time the body is not added
to the main context, it's the `agent_system_prompt` of the new loop. Let's bend
it to our need, create an `agents/code-reviewer.md` file at the top of the
project:

```markdown
---
name: code-reviewer
description: Reviews code for the classic student mistakes before a commit. Use it when the user asks for a review of a file.
tools: Read, Grep, Glob
model: haiku
---

You are a code reviewer. You never modify a file, you only read them.

Look for:
- passwords, tokens or keys written in the code
- `console.log` or `print` left for debugging
- errors that are not handled

Answer with at most 5 lines, one per problem, as `file:line: problem`.
If everything is fine, answer `nothing to report`.
```

- `name`, the name that the main agent uses to call it.
- `description`, when the main agent should delegate to it, it plays the same
  role as the description of a skill.
- `tools`, the only tools it can use, here it can read and search, but it
  can't edit a file or run a command, whatever the main agent asks.
- `model`, here `haiku`, the small and cheap model of Anthropic, reading files
  doesn't need more. Without this field it takes the same model as the main
  agent.

The last lines of the body are the interesting part: we decide the shape of
what comes back into the main context, 5 lines and not the whole file.

>[!NOTE]
>There are a lot of other fields (`disallowedTools`, `permissionMode`,
>`maxTurns`, `skills`, `memory`...), we will not overexplain them, only `name`
>and `description` are required.
>
>See more here: https://code.claude.com/docs/en/sub-agents#supported-frontmatter-fields

#### Launch the loop

Let's launch all of this without any account. A real model is a program that
reads the `messages` and answers with the next action, so we can put a fake one
in its place, a few `if`, and keep everything else for real: our skill, our
subagent, the tools and the loop.

First we need something to commit and to review, let's create a `server.js` with
two mistakes into it, a password in the code and a `console.log` that prints
it:

```js
// server.js
import express from 'express'

const app = express()
const port = process.env.PORT || 8080

const password = 'etna-password'

app.get('/login', (req, res) => {
    console.log('login with', req.query.password)
    if (req.query.password !== password)
        return res.sendStatus(401)

    return res.sendStatus(200)
})

app.listen(port, () => {
    console.log('server started on port', port)
})
```

And let's stage it:

```shell
git init
git add server.js
```

Then the agent, into an `agent.py` file at the top of the project:

```python
# agent.py
# The loop of an agent with a fake model: the tools, the skills and the
# subagent are real, only the decisions are written by hand.
import re
import subprocess
import sys
from pathlib import Path

import yaml


def load(path):
    """Split a skill or an agent file into its frontmatter and its body."""
    _, frontmatter, body = Path(path).read_text().split("---", 2)
    return yaml.safe_load(frontmatter), body.strip()


def words(text):
    """The words of a text, without the small ones (a, the, for...)."""
    return set(re.findall(r"\w{4,}", text.lower()))


def main_model(messages):
    """The fake main model: read the messages, answer with the next action."""
    system_prompt, prompt, results = messages[0], messages[1], messages[3::2]
    if not results:
        for line in system_prompt.splitlines():
            tool, name, description = line.split(" ", 2)
            if len(words(prompt) & words(description)) >= 2:
                return tool, name
        return "Answer", "nothing in my list for this, I do it my way."
    if messages[2].startswith("Agent"):
        return "Answer", results[0]
    if len(results) == 1:
        return "Bash", re.search(r"Run `(.+?)`", results[0])[1]
    files = re.findall(r"^\+\+\+ b/(.+)$", results[1], re.M)
    return "Answer", f"add: adding {', '.join(files)}."


def reviewer_model(messages):
    """The fake model of the subagent: read the file, then list the problems."""
    file, results = messages[1].split()[-1], messages[3::2]
    if not results:
        return "Read", file
    problems = []
    for number, line in enumerate(results[0].splitlines(), 1):
        if re.search(r"password = '", line):
            problems.append(f"{file}:{number}: password written in the code")
        if "console.log" in line:
            problems.append(f"{file}:{number}: console.log left")
    return "Answer", "\n".join(problems[:5]) or "nothing to report"


def run_tool(tool, value, prompt):
    """Run for real what the model asked."""
    if tool == "Skill":
        return load(f"skills/{value}/SKILL.md")[1]
    if tool == "Bash":
        return subprocess.run(value, shell=True, capture_output=True, text=True).stdout
    if tool == "Read":
        return Path(value).read_text()
    if tool == "Agent":
        body = load(f"agents/{value}.md")[1]
        return loop(value, reviewer_model, body, prompt)


def loop(name, model, system_prompt, prompt):
    """The agent loop, the same for the main agent and for the subagent."""
    messages = [system_prompt, prompt]
    while True:
        tool, value = model(messages)
        if tool == "Answer":
            print(f"[{name}] finished with {len(''.join(messages))} characters of context")
            return value
        print(f"[{name}] {tool}: {value}")
        messages += [f"{tool} {value}", run_tool(tool, value, prompt)]


lines = []
for path in sorted(Path("skills").glob("*/SKILL.md")):
    meta = load(path)[0]
    lines.append(f"Skill {meta['name']} {meta['description']}")
for path in sorted(Path("agents").glob("*.md")):
    meta = load(path)[0]
    lines.append(f"Agent {meta['name']} {meta['description']}")

print(loop("main", main_model, "\n".join(lines), sys.argv[1]))
```

It's a long file but keep your calm, the only important function is `loop`, it's
the one that we saw above:

- `loop`, asks the model what to do, runs the tool, puts the result into
  `messages`, and starts again until the model says `Answer`.
- `run_tool`, the 4 tools. Look at the last one: `Agent` calls `loop` again,
  with the body of `code-reviewer.md` as system prompt and new `messages`.
- `main_model` and `reviewer_model`, our fake models. The main one takes the
  first skill or agent that has 2 words in common with your prompt, a real model
  understands the sentence, but both only have the descriptions to choose.
- the end of the file does the same thing as `list_skills.py`, and gives the
  list as system prompt.

Let's ask for a commit message:

```shell
uv run --with pyyaml python agent.py "write a commit message for my staged changes"
```

```txt
[main] Skill: commit-message
[main] Bash: git diff --staged
[main] finished with 1543 characters of context
add: adding server.js.
```

Here are our 3 levels: the description was enough to choose `commit-message`,
then the `SKILL.md` was loaded, and its first step told the agent to run
`git diff --staged`. Now a review, this one is for the subagent:

```shell
uv run --with pyyaml python agent.py "review the file server.js"
```

```txt
[main] Agent: code-reviewer
[code-reviewer] Read: server.js
[code-reviewer] finished with 777 characters of context
[main] finished with 515 characters of context
server.js:7: password written in the code
server.js:10: console.log left
server.js:18: console.log left
```

The interesting part is the two contexts: the file was read by `code-reviewer`
into its own `messages`, and `main` only received the 3 lines of the report. Our
file is tiny, imagine the same thing with 40 files. And the line `18` is the
`server started on port`, there is no problem with it: our `if` can't know that,
a real model can, that's why we use one.

Let's break something now, replace the description of
`skills/commit-message/SKILL.md` by `Helps with git.` and ask for the commit
message again:

```txt
[main] finished with 213 characters of context
nothing in my list for this, I do it my way.
```

The skill is still here with all its instructions, tho nobody opens it. A real
model is more clever than our 2 words, but it's the same problem: a vague
description is a skill that is never used. Put the good one back before the
next part.

#### Use them into Claude Code

>[!NOTE]
>This part is optional, [Claude Code](https://code.claude.com/docs/en/overview)
>needs a paid Claude subscription or an Anthropic Console account (API key).
>Everything before works without it.

Claude Code looks for the project skills into `.claude/skills/` and for the
project subagents into `.claude/agents/`, so let's create a test project and
copy ours into it:

```shell
mkdir -p ~/agents-test/.claude
cp -r skills agents ~/agents-test/.claude/
cp server.js ~/agents-test/
cd ~/agents-test
git init
git add server.js
```

```tree
~/agents-test
├── .claude
│   ├── agents
│   │   └── code-reviewer.md    # .claude/agents/<name>.md
│   └── skills
│       └── commit-message
│           └── SKILL.md        # .claude/skills/<name>/SKILL.md
└── server.js                   # the file to commit and to review
```

We will use `claude -p` (print mode, it answers and exits) with
`--output-format stream-json --verbose`, that writes every step of the loop as
one JSON per line, so we can see which tools were called. Let's ask for a
commit message:

```shell
claude -p "write a commit message for my staged changes" --output-format stream-json --verbose > commit.jsonl
```

The final answer is into the `result` line, let's read it with
[jq](https://jqlang.org/), a small tool that reads JSON:

```shell
jq -r 'select(.type=="result") | .result' commit.jsonl
```

````txt
```
add: adding the express server with the login route.
```

Before you commit, two things in `server.js` look risky. The password is hardcoded at line 7, so it will end up in the git history. Line 10 also writes every password that's tried to the console logs.
````

Our convention is here, `add:`, lowercase, a dot at the end. And to see the
tools that were called, with the model that called them:

```shell
jq -r 'select(.type=="assistant") | .message.model as $model | .message.content[] | select(.type=="tool_use") | "\($model) \(.name) \(.input)"' commit.jsonl
```

```txt
claude-opus-5-5 Skill {"skill":"commit-message"}
claude-opus-5-5 Bash {"command":"git diff --staged","description":"Show staged changes"}
```

Here is our loop for real: the model saw `commit-message` into its list
(level 1), asked the `Skill` tool to load it (level 2), then followed the
first step of our `SKILL.md`, `git diff --staged`. The model name depends on
your account, and the answer may change a bit at each run, the model decides.

And if your commit message follows our convention, the skill works, so just
ask for a review !

```shell
claude -p "review server.js" --output-format stream-json --verbose > review.jsonl
jq -r 'select(.type=="assistant") | .message.model as $model | .message.content[] | select(.type=="tool_use") | "\($model) \(.name)"' review.jsonl
```

```txt
claude-opus-5-5 Agent
claude-haiku-5-5 Read
claude-haiku-5-5 SubagentHandback
claude-opus-5-5 Bash
```

The main agent called the `Agent` tool with our `code-reviewer`, the subagent
ran on `haiku` with only `Read` (its own tools) and gave back its report with
`SubagentHandback` (you may not have this line, it depends on the mode of
Claude Code), then the main
agent, which only got the report, ran `Bash` to check it before answering. You
can read the final answer with the same `jq -r 'select(.type=="result") |
.result'` as before.
