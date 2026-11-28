import {usePageIds} from '../automation.js';
import { ConnectedFeedbackComposer, createServiceDrafts } from "../service-feedback/composer.js";
/** Feedback-only host adaptation: one composer, attachment ownership and original save recovery. */
import { useCallback, useRef, useState, useSyncExternalStore, type MutableRefObject, type ReactNode } from "react";
import {createPortal} from "react-dom";
import {Clock3} from "lucide-react";
import { Button, Disclosure, Textarea, IconButton, Dialog } from "@dancingai/ui";
import type {
  ContextComposer,
  ContextComposerOptions,
} from "../feedback-ui/context-composer/index.js";
import type { ReferenceImageDraft } from "@dancingai/inspection-contracts/protocol";
import type { PageInspectionController } from "../inspection-ui/control/index.js";
import type { PageControlSnapshotAdapter } from "../inspection-ui/presentation/index.js";
import type { PageFileFeedbackController } from "../file-feedback/controller.js";
import { FileDirectory, FileFeedbackHistory, FileSubmissionResult } from "../file-feedback/view.js";
import type { PageV2RootOptions } from "../v2/contracts.js";
import type { SavedDraft } from "../v2/preferences.js";
import { ContextComposerPanel, type FeedbackEditorBinding } from "./composer.js";
import {FeedbackConnection, type FeedbackConnectionControls} from '../service-feedback/connection.js';
import { BorrowedContextComposerPanel } from "../feedback-session/borrowed-composer.js";
const emptySubscribe = () => () => {};
const emptySnapshot = () => undefined;

function InspectionFeedbackPanel({
  options,
  controller,
  adapter,
  fileFeedback,
  composer,
  open,
  presentation,
  saved,
  quickActions,
  onMounted,
  onBrowse,
  onClose,
}: {
  options: PageV2RootOptions;
  controller: PageInspectionController;
  adapter: PageControlSnapshotAdapter;
  fileFeedback: PageFileFeedbackController | undefined;
  composer: MutableRefObject<ContextComposer | null>;
  presentation?: "standard" | "inline";
  open: boolean;
  saved: SavedDraft | null;
  onFeedbackSpace?(id: string): void;
  onMounted(composer: ContextComposer | null): void;
  onBrowse(): void;
  onClose(): void;
  quickActions?: ContextComposerOptions["quickActions"];
}) {
  const state = useSyncExternalStore(
    fileFeedback?.subscribe ?? emptySubscribe,
    fileFeedback?.getSnapshot ?? emptySnapshot,
  );
  const snapshot = useSyncExternalStore(adapter.subscribe, adapter.getSnapshot);
  const ids = usePageIds();
  const [footer] = useState(() => options.document.createElement('div'));
  const [recordsOpen, setRecordsOpen] = useState(false);
  const [history, setHistory] = useState(false);
  const [images, setImages] = useState<readonly ReferenceImageDraft[]>(() =>
    controller.getReferenceImageDrafts(),
  );
  const [recovery, setRecovery] = useState(false);
  const submission: ContextComposerOptions["submission"] = fileFeedback
    ? {
        label: "提交反馈",
        subscribe: fileFeedback.subscribe,
        original: fileFeedback.readOriginal(),
        readOriginal: fileFeedback.readOriginal,
        async submit(content) {
          const result = await fileFeedback.submitComposition(content, images);
          if (result.state === 'saved') setImages([]);
          return result;
        },
        async submitMany(contents) {
          const result = await fileFeedback.submitCompositions(contents, images);
          if (result.state === 'saved') setImages([]);
          return result;
        },
        recover: () => fileFeedback.recoverComposition(),
      }
    : undefined;
  return (
    <>
      {options.editorPresentation ? (
        <BorrowedContextComposerPanel
          port={options.editorPresentation}
          presentation={presentation ?? "standard"}
          composer={composer}
          onMounted={onMounted}
          {...(quickActions ? { quickActions } : {})}
        />
      ) : (
        <ContextComposerPanel
          document={options.document}
          subject={options.role === "subject"}
          active={open}
          footer={footer}
          presentation={presentation ?? "standard"}
          composer={composer}
          canSwitch={() =>
            !fileFeedback ||
            !["preparing", "saving", "partial", "unknown"].includes(fileFeedback.getSnapshot().phase)
          }
          {...(options.contextRetention ? { retain: options.contextRetention } : {})}
          {...(submission ? { submission } : {})}
          {...(quickActions ? { quickActions } : {})}
          onMounted={onMounted}
          onBrowse={onBrowse}
          onClose={onClose}
        />
      )}
      {createPortal(<>
      {images.length > 0 && (
        <ul aria-label="原稿图片">
          {images.map((image) => (
            <li key={image.id}>{image.name}</li>
          ))}
        </ul>
      )}
      {fileFeedback && (
        <Disclosure variant="plain" className="dv-feedback-more" summary="保存位置与历史">
          <FileDirectory options={fileFeedback.options} />
          <Button {...ids('feedback-file-history-toggle')} variant="quiet" onClick={() => setHistory((value) => !value)}>
            查看目录反馈
          </Button>
          {history && <FileFeedbackHistory options={fileFeedback.options} />}
        </Disclosure>
      )}
      {(saved ||
        snapshot.annotation ||
        ["outcome-unknown", "unbound-unknown"].includes(snapshot.task)) && (
        <Disclosure
          variant="plain"
          open={recovery}
          onToggle={(event) => setRecovery(event.currentTarget.open)}
          summary={<>恢复原反馈草稿{saved?.uncertain ? "（原提交结果待核对）" : ""}</>}
        >
          <Textarea
            aria-label="原反馈草稿"
            readOnly
            value={snapshot.annotation || saved?.annotation || ""}
          />
          <p>
            原稿仍保留，可复制到上方正文。{saved?.uncertain ? "原提交可能已保存，请先核对。" : ""}
          </p>
        </Disclosure>
      )}
      {fileFeedback && state && state.phase !== "idle" && (
        <FileSubmissionResult
          allowUnknownAcknowledgement={false}
          controller={fileFeedback}
          state={state}
          draftText={
            state.originalContent || (state.result?.state === "unknown"
              ? state.result.originalRequest.content
              : snapshot.annotation || saved?.annotation || "")
          }
          onHistory={() => setHistory(true)}
          onNew={() => {
            if (["partial", "unknown"].includes(state.phase)) {
              setHistory(true);
              return;
            }
            fileFeedback.newDraft();
          }}
        />
      )}
      </>, footer)}
      {options.editorPresentation && (images.length > 0 || fileFeedback || saved || snapshot.annotation || ["outcome-unknown", "unbound-unknown"].includes(snapshot.task)) && <>
        <IconButton {...ids('feedback-records-open')} label="反馈记录与恢复" variant="quiet" onClick={() => setRecordsOpen(true)}><Clock3 size={14}/></IconButton>
        {recordsOpen && <Dialog {...ids('feedback-records-dialog')} floating open title="反馈记录与恢复" closeLabel="关闭反馈记录" onOpenChange={setRecordsOpen}><div ref={node => {if (node && footer.parentNode !== node) node.append(footer);}}/></Dialog>}
      </>}
    </>
  );
}
type FeedbackPanelProps = Omit<Parameters<typeof InspectionFeedbackPanel>[0], 'controller' | 'adapter'> & {
  controller?: PageInspectionController;
  adapter?: PageControlSnapshotAdapter;
  editor?: FeedbackEditorBinding;
  connection?: FeedbackConnectionControls;
  toolbarAccessory?: ReactNode;
};
export function FeedbackPanel(props: FeedbackPanelProps) {
  const [memory] = useState(createServiceDrafts);
  const [toolbarAccessory] = useState(() => {
    const slot = props.options.document.createElement('span');
    slot.className = 'composer-toolbar-accessory';
    return slot;
  });
  const releaseAccessory = useRef<(() => void) | undefined>(undefined);
  const {onMounted} = props;
  const attach = useCallback((composer: ContextComposer | null) => {
    releaseAccessory.current?.();
    releaseAccessory.current = composer?.bindToolbarAccessory?.(toolbarAccessory);
    onMounted(composer);
  }, [onMounted, toolbarAccessory]);
  let editor;
  if (props.editor) editor = <ContextComposerPanel document={props.options.document} subject={props.options.role === 'subject'} active={props.open}
    presentation={props.presentation ?? 'standard'} composer={props.composer} existing={props.editor} quickActions={props.quickActions}
    onMounted={attach} onBrowse={props.onBrowse} onClose={props.onClose}/>;
  else if (props.options.feedbackService) editor = <ConnectedFeedbackComposer {...props} onMounted={attach} memory={memory} service={props.options.feedbackService}/>;
  else if (props.controller && props.adapter) editor = <InspectionFeedbackPanel {...props} onMounted={attach} controller={props.controller} adapter={props.adapter}/>;
  else throw Error('FeedbackPanel requires its original editor or an Inspection feedback source.');
  return <>{props.connection && <FeedbackConnection controls={props.connection} active={props.open}/>} {editor}{createPortal(props.toolbarAccessory, toolbarAccessory)}</>;
}
