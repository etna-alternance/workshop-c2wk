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

In this workshop we will dissect the `pdf` skill of Anthropic, write our own
`commit-message` skill, then write a small Python script that does what an
agent does at startup with all its skills. No AI is needed for this part.

### Workshop

Anthropic publishes its own skills into a public repository, let's clone it:

```shell
git clone https://github.com/anthropics/skills anthropic-skills
```

Let's understand the whole structure:

```tree
anthropic-skills
├── README.md
├── skills                # 19 skills, one folder for each
│   ├── docx
│   ├── pdf
│   ├── pptx
│   ├── skill-creator     # the skill that creates skills
│   ├── xlsx
│   └── ...
├── spec                  # only a link to the specification on agentskills.io
└── template              # an empty skill to start from
```

The interesting part is that `docx`, `pdf`, `pptx` and `xlsx` are not toys, as
the `README.md` says:

> We've also included the document creation & editing skills that power
> Claude's document capabilities under the hood

https://github.com/anthropics/skills#about-this-repository

#### Dissect a native skill

Let's open the `pdf` skill:

```tree
skills/pdf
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

Let's look into the first lines of the `FORMS.md`:

```shell
head -4 anthropic-skills/skills/pdf/FORMS.md
```

```txt
**CRITICAL: You MUST complete these steps in order. Do not skip ahead to writing code.**

If you need to fill out a PDF form, first check to see if the PDF has fillable form fields. Run this script from this file's directory:
 `python scripts/check_fillable_fields.py <file.pdf>`, and depending on the result go to either the "Fillable fields" or "Non-fillable fields" and follow those instructions.
```

And here is the script, without its empty lines:

```python
# scripts/check_fillable_fields.py
import sys
from pypdf import PdfReader

reader = PdfReader(sys.argv[1])
if (reader.get_fields()):
    print("This PDF has fillable form fields")
else:
    print("This PDF does not have fillable form fields; you will need to visually determine where to enter data")
```

The agent doesn't read this file, it runs it, and only the printed line comes
back to it. A script is something the model would otherwise rewrite each time,
so it's cheaper and more reliable to give it a ready one.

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

#### Rules of the frontmatter

Only `name` and `description` are required, let's scrap the specification to
know what we can put into them:

> The required `name` field:
>
> * Must be 1-64 characters
> * May only contain unicode lowercase alphanumeric characters (`a-z`, `0-9`)
> and hyphens (`-`)
> * Must not start or end with a hyphen (`-`)
> * Must not contain consecutive hyphens (`--`)
> * Must match the parent directory name

> The required `description` field:
>
> * Must be 1-1024 characters
> * Should describe both what the skill does and when to use it
> * Should include specific keywords that help agents identify relevant tasks

https://agentskills.io/specification#frontmatter

The other fields (`license`, `compatibility`, `metadata`, `allowed-tools`) are
optional, we will not use them.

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

Pretty straight forward, let's put our name and a first description into
`skills/commit-message/SKILL.md`:

```markdown
---
name: commit-message
description: Write a git commit message as <type>: <what changed>, for the staged changes.
---

# Insert instructions below
```

The `skill-creator` skill comes with a validator, `quick_validate.py`, into its
`scripts` folder. It needs [PyYAML](https://pypi.org/project/PyYAML/), so we
run it through [uv](https://docs.astral.sh/uv/):

```shell
uv run --with pyyaml python anthropic-skills/skills/skill-creator/scripts/quick_validate.py skills/commit-message
```

```txt
Invalid YAML in frontmatter: mapping values are not allowed here
  in "<unicode string>", line 2, column 50:
     ... e a git commit message as <type>: <what changed>, for the staged ...
                                         ^
```

Let's decrypt it: in YAML, a `:` followed by a space separates a key from its
value, and the `^` points just after `<type>`, so YAML sees a second key into
our description. Also, the validator refuses `<` and `>` into a description,
so let's keep the format for the instructions and say in the description when
to use the skill.

Here is the whole `SKILL.md`:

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

We've defined here a skill with one level 1 (the description, with the words
the user will type: "commit message", "commit", "staged") and one level 2 (the
steps), our skill is small enough to not need a level 3. Run the validator
again:

```shell
uv run --with pyyaml python anthropic-skills/skills/skill-creator/scripts/quick_validate.py skills/commit-message
```

```txt
Skill is valid!
```

>[!NOTE]
>If you don't have `uv`, create a virtual env with `python3 -m venv .venv`,
>install the package with `.venv/bin/pip install pyyaml`, and use
>`.venv/bin/python` instead of `uv run --with pyyaml python`.

>[!WARNING]
>The validator doesn't check that the `name` is the same as the folder name,
>tho the specification requires it, and some agents will refuse the skill.

>[!NOTE]
>This folder is all you need: you can put it into `.claude/skills/` for Claude
>Code (we will do it later), upload it as a ZIP on [claude.ai](https://claude.ai)
>into `Customize > Skills` (the doc says it works even with the Free plan), use
>it through the Claude API, or give it to any agent of the
>[client showcase](https://agentskills.io/clients).
>
>See more here: https://support.claude.com/en/articles/12512180-using-skills-in-claude

#### What the agent sees at startup

We know the theory of level 1, let's do it by hand. At the top of the project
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

10 KB always loaded, 300 KB of `SKILL.md` loaded one at a time when a task
needs it, and 14 MB of references, scripts and assets that are read or run
only on demand (your numbers may be higher, their repository is growing).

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

In this workshop we will see how the loop works and where the skills plug into
it, then we will write a `code-reviewer` subagent, and if you have a Claude
account that can run Claude Code, we will run our skill and our subagent for
real.

### Workshop

#### The agent loop

This is not a real program, tho it's the whole idea of an agent in a few lines
of Python:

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
and running this tool means starting another loop:

```python
# still not a real program
def run_tool(tool, input):
    if tool == "Agent":
        sub_messages = [agent_system_prompt, input]  # a new and empty context
        # ... the same while loop, with the tools of the subagent only ...
        return last_text_of_the_subagent             # only this comes back to the main agent
```

Keep in mind the difference: a skill adds instructions into the current
context, a subagent opens a new context and gives back only a summary. The
files it read, the commands it ran, all of this stays into its own context.

Anthropic uses this into its own `skill-creator`, there is an `agents` folder
next to the `SKILL.md`:

```shell
ls anthropic-skills/skills/skill-creator/agents
```

```txt
analyzer.md  comparator.md  grader.md
```

Those are the instructions that the `skill-creator` gives to a subagent when it
tests a skill (for example `grader.md` evaluates the outputs of a test run),
so the main conversation only gets the grades back and not the whole test.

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

Same as a skill, a frontmatter and a body, tho this time the body is not added
to the main context, it's the `agent_system_prompt` of the new loop. Let's bend
it to our need, create an `agents/code-reviewer.md` file at the top of the
project:

```markdown
---
name: code-reviewer
description: Reviews code for the classic student mistakes before a commit. Use it when the user asks for a review of a file or of the staged changes.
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

#### Use them into Claude Code

>[!NOTE]
>This part is optional, [Claude Code](https://code.claude.com/docs/en/overview)
>needs a paid Claude subscription or an Anthropic Console account (API key).
>The rest of the workshop works without it.

Claude Code looks for the project skills into `.claude/skills/` and for the
project subagents into `.claude/agents/`, so let's create a test project and
copy ours into it:

```shell
mkdir -p ~/agents-test/.claude
cp -r skills agents ~/agents-test/.claude/
cd ~/agents-test
git init
```

```tree
~/agents-test
└── .claude
    ├── agents
    │   └── code-reviewer.md    # .claude/agents/<name>.md
    └── skills
        └── commit-message
            └── SKILL.md        # .claude/skills/<name>/SKILL.md
```

Now we need something to commit and to review, let's create a `server.js` with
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
git add server.js
```

We will use `claude -p` (print mode, it answers and exits) with
`--output-format stream-json --verbose`, that writes every step of the loop as
one JSON per line, so we can see which tools were called. Let's ask for a
commit message:

```shell
claude -p "write a commit message for my staged changes" --output-format stream-json --verbose > commit.jsonl
```

The final answer is into the `result` line:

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
`SubagentHandback` (this name may change between versions), then the main
agent, which only got the report, ran `Bash` to check it before answering. You
can read the final answer with the same `jq -r 'select(.type=="result") |
.result'` as before.
