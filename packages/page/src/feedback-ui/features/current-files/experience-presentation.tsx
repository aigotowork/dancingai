/** @aiPurpose Adopt the shared button foundation for new Feedback features while preserving the original recovery owner. */
import type {ReactNode} from 'react';
import {Button} from '@dancingai/ui';
import {CurrentFilesProvider, useCurrentFilesRecovery, type CurrentFilesButtonProps} from './presentation.js';

function FeedbackButton({variant, ...props}: CurrentFilesButtonProps) {return <Button {...props} variant={variant === 'outline' ? 'secondary' : 'primary'}/>;}
/** @aiPurpose Select common presentation without creating another draft or action owner. @aiUsage Mount beneath a host Surface and optional CurrentFilesProvider recovery injection. */
export function FeedbackPresentation({children}: {children: ReactNode}) {
  const recovery = useCurrentFilesRecovery();
  return <CurrentFilesProvider recovery={recovery} button={FeedbackButton}>{children}</CurrentFilesProvider>;
}

/** @aiPurpose Use only the observed status for visual emphasis. @aiUsage Unknown vocabulary remains neutral and retains its original label. */
export function feedbackStatusTone(status?: string): 'info' | 'warning' | 'success' | 'neutral' {
  return status === 'open' ? 'info' : status === 'addressed' ? 'warning' : status === 'resolved' ? 'success' : 'neutral';
}
/** @aiPurpose Format the supplied creation fact without inventing recent activity. @aiUsage Full source timestamp remains in the row identity disclosure. */
export function FeedbackTime({value}: {value?: string}) {
  if (!value) return <span className="feedback-reading-note">时间未提供</span>;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return <span>{value}</span>;
  return <time dateTime={value} title={value}>{new Intl.DateTimeFormat('zh-CN', {year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false}).format(date)}</time>;
}
/** @aiPurpose Keep exact source identity selectable and complete metadata available on demand. @aiUsage Place inside a native disclosure; selecting this text has no clipboard or domain effect. */
export function FeedbackIdentity({address, author, createdAt}: {address: string; author?: string; createdAt?: string}) {
  return <dl className="feedback-identity-facts"><div><dt>保存地址（可选中复制）</dt><dd><code>{address}</code></dd></div>
    {author && <div><dt>作者</dt><dd>{author}</dd></div>}{createdAt && <div><dt>完整创建时间</dt><dd><time dateTime={createdAt}>{createdAt}</time></dd></div>}</dl>;
}
