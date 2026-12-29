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
