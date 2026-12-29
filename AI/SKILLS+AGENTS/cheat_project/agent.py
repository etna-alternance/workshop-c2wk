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
