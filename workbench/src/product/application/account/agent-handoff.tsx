/** @aiPurpose Copy a project-specific Agent task with a credential-free CLI recipe. */
import {SERVICE_PROTOCOL} from '@dancingai/api/service';
import {useState} from 'react';
import {Field, Select} from '@dancingai/ui';
import {CopyAccountValue} from './forms';
import {bashQuote, projectCliInstall} from './project-cli-install';

type Role = 'submit' | 'manage';

function cliRecipe(endpoint: string, projectId: string, role: Role) {
  return [
    projectCliInstall(endpoint) + ' &&',
    'unset DANCINGAI_ENDPOINT DANCINGAI_ORIGIN DANCINGAI_PROJECT DANCINGAI_CONNECTION &&',
    'export DANCINGAI_CONNECTION_CONFIG="$PWD/.dancingai/connection.json" &&',
    `bash -eu -s -- ${bashQuote(JSON.stringify({endpoint, projectId, expectedRole: role, tokenEnv: 'DANCINGAI_TOKEN'}))} <<'DANCINGAI_CONNECT'`,
    '  umask 077',
    '  mkdir -p -- "${DANCINGAI_CONNECTION_CONFIG%/*}"',
    '  if ! (set -C; printf \'%s\\n\' "$1" > "$DANCINGAI_CONNECTION_CONFIG") 2>/dev/null &&',
    '     ! printf \'%s\\n\' "$1" | cmp -s -- - "$DANCINGAI_CONNECTION_CONFIG"; then',
    '    echo "Existing project connection was kept. Use a fresh task directory for this project or role." >&2',
    '    exit 1',
    '  fi',
    '  discovery="$(dancingai discover)"',
    '  printf \'%s\\n\' "$discovery" | env -u DANCINGAI_TOKEN node -e \'',
    '    const {readFileSync} = require("node:fs");',
    '    const d = JSON.parse(readFileSync(0, "utf8"));',
    '    const c = JSON.parse(readFileSync(process.env.DANCINGAI_CONNECTION_CONFIG, "utf8"));',
    `    if (d.protocol !== "${SERVICE_PROTOCOL}" || d.endpoint !== c.endpoint ||`,
    '        d.project?.id !== c.projectId || !d.actor?.id) {',
    '      console.error("Discovery identity differs. Confirm the full project URL and project ID.");',
    '      process.exit(1);',
    '    }',
    role === 'manage' ? '    if (d.project.capabilities?.read !== true) {' :
      '    if (d.project.capabilities?.create !== true || d.project.capabilities?.read !== false) {',
    `      console.error("Discovery lacks the expected ${role} access. Ask the host for this project’s ${role} token.");`,
    '      process.exit(1);',
    '    }',
    "  '",
    '  printf \'%s\\n\' "$discovery"',
    ...(role === 'manage' ? ['  dancingai feedback list'] : []),
    'DANCINGAI_CONNECT',
  ].join('\n');
}

/** @aiPurpose Copy a browser integration or feedback reading task. @aiUsage Supply the project's configured origins to check the target before copying. */
export function AgentHandoff({project, endpoint, page, pageHref, mayConnect, initialRole = 'submit'}: {
  project: {id: string; name: string}; endpoint: string; page?: URL | undefined; pageHref: string; mayConnect: boolean; initialRole?: Role;
}) {
  const [role, setRole] = useState(initialRole);
  const guide = endpoint + 'docs/guides/project-quickstart.md';
  const prompt = [
    role === 'manage' ? `Connect to DancingAI project ${JSON.stringify(project.name)} with manage access and list its feedback.` :
      `Integrate DancingAI project ${JSON.stringify(project.name)} with this exact webpage: ${pageHref}`,
    '',
    'Use Linux with Node.js 24.21.0 through 24.x, Bash and curl. Run this in a fresh task directory and keep the same shell for follow-up commands.',
    `Have the Agent host privately inject this project's ${role} token as DANCINGAI_TOKEN. Keep the value out of chat, clipboard, source, URLs, command arguments and logs.`,
    '',
    '```bash',
    cliRecipe(endpoint, project.id, role),
    '```',
    '',
    'Confirm the discovered actor is the intended one. If the token is missing, ask the host to inject it privately. For HTTP 401, check that the token belongs to this project and is current. If the target differs, stop and get the correct full project URL and project ID from Workbench.',
    ...(role === 'manage' ? [
      'Report the connected project, actor and read access only after discovery succeeds. Report an empty list as empty. For an agreed item, copy its exact address from the list into FEEDBACK_ID and read it:',
      '```bash',
      'dancingai feedback read -- "$FEEDBACK_ID"',
      '```',
      `If asked to report handling, require the handling capability and follow ${guide}#manage to read the original basis before writing.`,
    ] : [
      `Install the token-free script and verify the page entry using ${guide}#submit. In the target page, open Inspection → 反馈 → 反馈连接 and confirm it points to this project.`,
      ...(page && !mayConnect ? [`Ask the project owner to allow this webpage origin before connecting: ${page.origin}`] : []),
      'You can install and check the page entry before the token is available. Report authentication as pending until verified. The submit role can create feedback and check its original request.',
      'Send a test submission only with authorization. Check its original receipt with dancingai feedback request -- "$REQUEST_ID".',
    ]),
    'If a write has an unknown or partial result, retain the original request and receipt and look it up by its original requestId before taking further action.',
  ].join('\n');
  return <details className="account-disclosure">
    <summary>交给 Agent</summary>
    <div className="account-dialog-section">
      <Field label="选择任务">{props => <Select {...props} value={role} onChange={e => setRole(e.target.value === 'manage' ? 'manage' : 'submit')}>
        <option value="submit">在网页上收集反馈（submit）</option>
        <option value="manage">读取和处理项目反馈（manage）</option>
      </Select>}</Field>
      {role === 'submit' && !page && <p>先在上方填写目标网页 URL，即可复制接入指令。</p>}
      {(role === 'manage' || page) && <CopyAccountValue key={role} label="Agent 指令" value={prompt} rows={9}/>}
    </div>
  </details>;
}
