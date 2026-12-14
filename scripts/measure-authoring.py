"""Run from the repository root with tiktoken installed. No prototype data leaves the machine."""
import json
import subprocess
from pathlib import Path
import tiktoken

baseline = "be4b63b2c21693b7e379e6830712f2484285f804"
encoder = tiktoken.get_encoding("o200k_base")


def measure(data):
    return len(data), len(encoder.encode_ordinary(data.decode("utf-8")))


subprocess.run(["npm", "run", "build"], check=True)
for project in ["pico", "operations"]:
    root = Path("examples") / project
    print(project, "(bytes, tokens)")
    for file in ["model.js", "view.js", "scenarios.json"]:
        path = root / file
        before = subprocess.check_output(["git", "show", baseline + ":" + path.as_posix()])
        print(file, measure(before), "->", measure(path.read_bytes()))
    # Rebuild a fresh in-memory graph so local edits to saved checkpoints cannot skew the comparison.
    code = """
import {atlas} from './dist/atlas.js'
import {contextFor} from './dist/core.js'
import {inspectForAgent} from './dist/agent.js'
import {readFileSync} from 'node:fs'
const dir='./examples/'+process.argv[1]+'/'
const spec=(await import(dir+'model.js')).default
const view=await import(dir+'view.js')
const g=atlas(spec,view,JSON.parse(readFileSync(dir+'scenarios.json','utf8')))
const n=g.nodes.find(n=>n.state.phase==='timeout'||n.state.screen==='declined')
const action=n.state.phase==='timeout'?'retry':'wallet'
console.log(JSON.stringify([inspectForAgent(spec,g,n.id),contextFor(spec,g,{from:n.id,action})].map(v=>JSON.stringify(v))))
"""
    payloads = json.loads(subprocess.check_output(["node", "--input-type=module", "-e", code, project]))
    print("context", [len(encoder.encode_ordinary(v)) for v in payloads])
print("Shared kit", measure(Path("src/kits.ts").read_bytes()))
