"""One-time, source-only relocation; maintained code lives in the destination afterward."""
import hashlib
import json
import os
from pathlib import Path
import re
import shutil

raise SystemExit('Historical one-time relocation recipe: do not rerun over maintained source. See migration-source-map.json.')

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT.parent / 'my-harness'
groups = {
    'inspection-contracts': [('inspection/shared', 'values'), ('inspection/protocol', 'protocol'), ('inspection/context', 'context'), ('inspection/design-context', 'design-context')],
    'inspection': [('inspection/' + name, dest) for name, dest in [('runtime-core', 'runtime/core'), ('runtime-react', 'runtime/react'), ('runtime-visual', 'runtime/visual'), ('runtime-browser', 'runtime/browser'), ('runtime-ws-client', 'transport'), ('client', 'client'), ('overlay-agent', 'overlay'), ('audit-core', 'audit'), ('adapters', 'adapters')]],
    'feedback': [('feedback/' + name, dest) for name, dest in [('core', 'model'), ('contract', 'contract'), ('clients', 'clients'), ('storage', 'storage'), ('application', '')]],
    'api': [('events', 'events'), ('inspection/server', 'inspection/server'), ('inspection/client-transport', 'inspection/transport'), ('@apps/api', ''), ('@workflows/page-review', 'page-review-workflow'), ('@apps/api/hosted', 'hosted')],
    'page': [('@apps/inspection-page', ''), ('inspection/workspace', 'inspection-ui/workspace'), ('inspection/page-ui', 'inspection-ui/presentation'), ('inspection/page-control', 'inspection-ui/control'), ('feedback/ui', 'feedback-ui')],
    'vite-plugin': [('inspection/vite-plugin', '')],
    'capture': [('capture', '')], 'ui': [('ui', '')],
    'service-contract': [('service-contract', '')], 'cli': [('@apps/cli', '')],
}
names = {'inspection-contracts': '@dancingai/inspection-contracts', 'inspection': '@dancingai/inspection', 'feedback': '@dancingai/feedback', 'api': '@dancingai/api', 'page': '@dancingai/inspection-page', 'vite-plugin': '@dancingai/vite-plugin', 'capture': '@icomment/sources', 'ui': '@dancingai/ui', 'service-contract': '@dancingai/service-contract', 'cli': '@dancingai/cli'}
records = []
for group, entries in groups.items():
    for source, dest in entries:
        path = SOURCE / (source[1:] if source.startswith('@') else 'capabilities/' + source)
        records.append({'group': group, 'source': path, 'dest': dest, 'manifest': json.loads((path / 'package.json').read_text())})

def relocated(record, relative):
    parts = relative.parts
    base = ROOT / 'packages' / record['group']
    prefix = record['dest']
    # Capture intentionally retains its platform source roots and public layout.
    if record['group'] == 'capture': return base / relative
    if not parts: return base
    if parts[0] in ('src', 'dist'):
        return base / parts[0] / prefix / Path(*parts[1:])
    if parts[0] in ('test', 'tests', 'docs', '.docs', 'scripts', 'schema', 'protocol', 'current-schema', '.patches'):
        return base / parts[0] / prefix / Path(*parts[1:])
    if relative.name == 'AGENTS.md': return base / 'docs' / prefix / 'SOURCE-AGENTS.md'
    if relative.name.lower().startswith(('readme', 'license')): return base / 'docs' / prefix / relative.name
    return base / prefix / relative

exports = {}
for r in records:
    for key, value in r['manifest'].get('exports', {}).items():
        old = r['manifest']['name'] + ('' if key == '.' else key[1:])
        prefix = r['dest']
        # Deliberate ergonomic public runtime names, independent of private layout.
        prefix = {'runtime/core': 'core', 'runtime/react': 'react', 'runtime/visual': 'visual', 'runtime/browser': 'browser'}.get(prefix, prefix)
        if r['manifest']['name'] == '@icomment/core':
            prefix = '' if key.startswith('./model') else 'model'
        if r['manifest']['name'] == '@dancingai/inspection-server': prefix = 'inspection/node'
        if r['manifest']['name'] == '@dancingai/hosted-api' and key == './binding': prefix = ''; key = './binding'
        suffix = '' if key == '.' else key[1:]
        new = names[r['group']] + ('/' + prefix if prefix else '') + suffix
        def target(v):
            if isinstance(v, str): return './' + str(relocated(r, Path(v)).relative_to(ROOT / 'packages' / r['group']))
            return {k: target(x) for k, x in v.items()}
        mapped = target(value)
        def native(v):
            if isinstance(v, dict): v = v.get('import') or v.get('types')
            p = Path(v)
            if p.parts[0] == 'dist':
                p = Path('src', *p.parts[1:]); p = p.with_suffix('.ts')
                if not (r['source'] / p).exists(): p = p.with_suffix('.tsx')
            return relocated(r, p)
        exports[old] = (new, r['group'], mapped, native(value))

excluded = {'node_modules', 'dist', '.git', '.archive', '.archived', '.controller', '.sketches', '.local', 'evidence', 'artifacts', 'coverage', 'build-inputs', 'distribution', '.cache', '.test-build'}
copied = {}
for r in records:
    for directory, dirs, files in os.walk(r['source']):
        dirs[:] = [d for d in dirs if d not in excluded and not (Path(directory) / d / 'package.json').exists()]
        for name in files:
            p = Path(directory) / name
            if p.is_symlink() or name in ('package.json', 'package-lock.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml') or name.startswith('.env'): continue
            target = relocated(r, p.relative_to(r['source']))
            target.parent.mkdir(parents=True, exist_ok=True)
            if target.exists(): target.chmod(0o644)
            shutil.copy2(p, target); target.chmod(0o644); copied[p.resolve()] = target

for source, dest in [('apps/workbench', 'workbench'), ('products/inspection-central', 'service'), ('examples/reading-room', 'examples/reading-room'), ('examples/inspection-service', 'examples/inspection-service'), ('examples/feedback-watch-bot', 'examples/feedback-watch-bot')]:
    for directory, dirs, files in os.walk(SOURCE / source):
        dirs[:] = [d for d in dirs if d not in excluded]
        for name in files:
            p = Path(directory) / name
            if p.is_symlink() or name in ('package-lock.json', 'pnpm-lock.yaml') or name.startswith('.env'): continue
            target = ROOT / dest / p.relative_to(SOURCE / source)
            target.parent.mkdir(parents=True, exist_ok=True)
            if target.exists(): target.chmod(0o644)
            shutil.copy2(p, target); target.chmod(0o644); copied[p.resolve()] = target

def find_destination(path):
    path = path.resolve()
    if path in copied: return copied[path]
    for r in sorted(records, key=lambda r: -len(str(r['source']))):
        if path.is_relative_to(r['source']): return relocated(r, path.relative_to(r['source']))
    return None

def local_spec(caller, target):
    result = os.path.relpath(target, caller.parent)
    if not result.startswith('.'): result = './' + result
    if result.endswith('.tsx'): result = result[:-4] + '.js'
    elif result.endswith('.ts') and not result.endswith('.d.ts'): result = result[:-3] + '.js'
    return result

for original, target in copied.items():
    if target.suffix not in ('.ts', '.tsx', '.js', '.mjs', '.mts', '.css', '.html', '.json'): continue
    try: body = target.read_text()
    except UnicodeDecodeError: continue
    owner = next((r['group'] for r in records if target.is_relative_to(ROOT / 'packages' / r['group'])), None)
    def rewrite(match):
        quote, spec = match.group(1), match.group(2)
        if spec in exports:
            new, group, _, native = exports[spec]
            if owner == group and target.suffix != '.json': new = local_spec(target, native)
            return quote + new + quote
        if spec.startswith(('./', '../')):
            resolved = (original.parent / spec).resolve()
            destination = find_destination(resolved)
            if destination and destination != resolved:
                return quote + local_spec(target, destination) + quote
        return match.group(0)
    body = re.sub(r"(['\"])([^'\"\n]+)\1", rewrite, body)
    target.write_text(body)

for group in groups:
    members = [r for r in records if r['group'] == group]
    manifest = {'name': names[group], 'version': '0.1.0', 'type': 'module', 'private': True, 'files': ['dist', 'src', 'schema', 'protocol', 'current-schema', 'assets', 'docs'], 'exports': {}, 'dependencies': {}, 'peerDependencies': {}}
    for old, (new, owner, target, _) in exports.items():
        if owner == group: manifest['exports']['.' + new[len(names[group]):]] = target
    for r in members:
        for section in ('dependencies', 'peerDependencies'):
            for dep, version in r['manifest'].get(section, {}).items():
                if dep == '@dancingai/workbench': continue
                mapped = exports.get(dep)
                if mapped:
                    if mapped[1] == group: continue
                    dep, version = names[mapped[1]], 'workspace:*'
                if dep == '@icomment/xschema': version = 'file:../../vendor/icomment-xschema-0.1.0.tgz'
                manifest[section][dep] = version
    manifest['scripts'] = {'build': 'node ../../scripts/build.mjs ' + group}
    (ROOT / 'packages' / group / 'package.json').write_text(json.dumps(manifest, indent=2) + '\n')

(ROOT / '.docs/designs/migration-source-map.json').write_text(json.dumps({'sourceRoot': str(SOURCE), 'publicImports': {k: v[0] for k, v in exports.items()}, 'sources': [{'source': str(p.relative_to(SOURCE)), 'destination': str(t.relative_to(ROOT)), 'sha256': hashlib.sha256(p.read_bytes()).hexdigest()} for p, t in copied.items()]}, indent=2) + '\n')
print(f'Relocated {len(copied)} source/resource files into {len(groups)} packages and application directories.')
