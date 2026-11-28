/** @aiPurpose Copy a project-specific Agent task with a credential-free CLI recipe. */
import {PROJECT_CLI_SUFFIX, REACT_VITE_SUFFIX, SERVICE_PROTOCOL} from '@dancingai/api/service';
import {useState} from 'react';
import {Field, Select} from '@dancingai/ui';
import {CopyAccountValue} from './forms';
import {bashQuote, projectCliInstall} from './project-cli-install';

type Task = 'integrate' | 'triage';

function cliRecipe(endpoint: string, projectId: string) {
  return [
    projectCliInstall(endpoint) + ' &&',
    'unset DANCINGAI_ENDPOINT DANCINGAI_ORIGIN DANCINGAI_PROJECT DANCINGAI_CONNECTION &&',
    'export DANCINGAI_CONNECTION_CONFIG="$PWD/.dancingai/connection.json" &&',
    `bash -eu -s -- ${bashQuote(JSON.stringify({endpoint, projectId, tokenEnv: 'DANCINGAI_TOKEN'}))} <<'DANCINGAI_CONNECT'`,
    '  umask 077',
    '  mkdir -p -- "${DANCINGAI_CONNECTION_CONFIG%/*}"',
    '  if ! (set -C; printf \'%s\\n\' "$1" > "$DANCINGAI_CONNECTION_CONFIG") 2>/dev/null &&',
    '     ! printf \'%s\\n\' "$1" | cmp -s -- - "$DANCINGAI_CONNECTION_CONFIG"; then',
    '    echo "Existing project connection was kept. Use a fresh task directory for this project." >&2',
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
    '    if (d.project.capabilities?.read !== true || d.project.capabilities?.create !== true) {',
    `      console.error("Discovery lacks full project access. Ask the host for this project’s token.");`,
    '      process.exit(1);',
    '    }',
    "  '",
    '  printf \'%s\\n\' "$discovery"',
    '  dancingai feedback list',
    'DANCINGAI_CONNECT',
  ].join('\n');
}

/** @aiPurpose Copy a browser integration or feedback reading task. @aiUsage Supply the project's configured origins to check the target before copying. */
export function AgentHandoff({project, endpoint, page, pageHref, mayConnect, initialTask = 'triage'}: {
  project: {id: string; name: string}; endpoint: string; page?: URL | undefined; pageHref: string; mayConnect: boolean; initialTask?: Task;
}) {
  const [task, setTask] = useState(initialTask);
  const guide = endpoint + 'docs/guides/project-quickstart.md';
  const tokenInstruction = "Have the Agent host privately inject this project's token as DANCINGAI_TOKEN for CLI and CI. In the browser, enter it in Feedback → Feedback connection. Keep it out of source, URLs, clipboard instructions and logs.";
  const prompt = (task === 'triage' ? [
    `Connect to DancingAI project ${JSON.stringify(project.name)} with its project token and list its feedback.`,
    'Use Linux with Node.js 24.21.0 through 24.x, Bash and curl. Run this in a fresh task directory and keep the same shell for follow-up commands.',
    tokenInstruction,
    'Confirm the discovered project and actor before reporting read access. For HTTP 401, check that the project token is current and belongs to this project.',
    '',
    '```bash',
    cliRecipe(endpoint, project.id),
    '```',
    '',
    'Report an empty list as empty. For an agreed item, copy its exact address into FEEDBACK_ID and read it:',
    '```bash',
    'dancingai feedback read -- "$FEEDBACK_ID"',
    '```',
    `If asked to report handling, follow ${guide}#manage to read the original basis before writing.`,
  ] : [
    `Integrate DancingAI project ${JSON.stringify(project.name)} with this exact webpage: ${pageHref}`,
    '',
    `Start at ${guide}#react. Add dancingai.connection.json at the app root with ${JSON.stringify({endpoint, projectId: project.id, tokenEnv: 'DANCINGAI_TOKEN'})}.`,
    `For React + Vite download ${endpoint + REACT_VITE_SUFFIX} and extract the whole dancingai/ directory into vendor/dancingai/. Mount DancingAI.mjs once in the shared root. Add objectSources from the same folder to vite.config before JSX lowering, then verify component and HTML source files and lines.`,
    `For Next.js, follow ${guide}#nextjs. Use the React component for hosted feedback; the advanced Webpack adapter is a separate distribution. For other pages use the hosted script from ${guide}#script. Use one page entry.`,
    `For releases, add the build ID to the page and publish hidden Source Maps from the same build using the SDK in ${endpoint + PROJECT_CLI_SUFFIX}. Follow ${endpoint}docs/guides/source-maps.md.`,
    `For Agent readback, install the dancingai command from ${guide}#cli. Run it at the app root against the shared config.`,
    ...(page && !mayConnect ? [`Ask the project owner to allow this webpage origin before connecting: ${page.origin}`] : []),
    tokenInstruction,
    'You can install and check the page entry before the token is available. Report authentication as pending until verified.',
    'Send one test feedback only with authorization. Verify the original record by reading the receipt and the feedback in this project.',
  ]).concat('If a write has an unknown or partial result, retain the original request and receipt and look it up by its original requestId before taking further action.').join('\n');
  return <details className="account-disclosure">
    <summary>交给 Agent</summary>
    <div className="account-dialog-section">
      <Field label="选择任务">{props => <Select {...props} value={task} onChange={e => setTask(e.target.value === 'triage' ? 'triage' : 'integrate')}>
        <option value="integrate">在网页上收集反馈</option>
        <option value="triage">读取和处理项目反馈</option>
      </Select>}</Field>
      {task === 'integrate' && !page && <p>先在上方填写目标网页 URL，即可复制接入指令。</p>}
      {(task === 'triage' || page) && <CopyAccountValue key={task} label="Agent 指令" value={prompt} rows={5}/>}
    </div>
  </details>;
}
