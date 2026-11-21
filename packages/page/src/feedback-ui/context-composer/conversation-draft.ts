import type {PromptContent} from './contracts.js';
import {cloneJson, promptHasComment, PROMPT_MAX_COMMENTS, validatePromptContent} from './model.js';

/** Owns local comment identity and ordered edits; persistence and remote effects belong to the host. */
export class ConversationDraft {
  private readonly content: PromptContent;
  constructor(content: PromptContent) {validatePromptContent(content); this.content = cloneJson(content);}
  snapshot(): PromptContent {return cloneJson(this.content);}
  commit(nextCommentId: string): ConversationDraft {
    const {title, commentId, comments = [], ...current} = this.content;
    if (!promptHasComment(current) || comments.length >= PROMPT_MAX_COMMENTS) throw Error('当前评论为空或已达到评论数量上限。');
    const id = commentId ?? 'initial';
    if (nextCommentId === id) throw Error('下一条评论必须拥有新的身份。');
    return new ConversationDraft({...(title !== undefined ? {title} : {}), commentId: nextCommentId, body: '', references: [], nextId: 1, comments: [...comments, {...current, id}]});
  }
  update(id: string, body: string): ConversationDraft {
    this.requireComment(id);
    return new ConversationDraft({...this.content, comments: this.content.comments!.map(comment => comment.id === id ? {...comment, body} : comment)});
  }
  removeMaterial(commentId: string, id: number): ConversationDraft {
    this.requireComment(commentId);
    return new ConversationDraft({...this.content, comments: this.content.comments!.map(comment => comment.id === commentId ? {
      ...comment, body: comment.body.split(`[#${id}]`).join(''),
      references: comment.references.filter(item => item.id !== id),
      ...(comment.images ? {images: comment.images.filter(item => item.id !== id)} : {}),
      ...(comment.resources ? {resources: comment.resources.filter(item => item.id !== id)} : {}),
    } : comment)});
  }
  remove(id: string): ConversationDraft {
    this.requireComment(id);
    return new ConversationDraft({...this.content, comments: this.content.comments!.filter(comment => comment.id !== id)});
  }
  private requireComment(id: string): void {
    if (!this.content.comments?.some(comment => comment.id === id)) throw Error('原评论已不存在，请刷新当前内容。');
  }
}
