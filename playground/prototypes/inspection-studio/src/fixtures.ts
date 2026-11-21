/** @aiPurpose Supply deterministic presentation samples for object selection, long reads, attachments and recovery. */
export type SubjectId = 'room'|'pageHeader'|'pageIntro'|'shelf'|'pageFooter'|'article'|'heading'|'title'|'titleTypography'|'titleLine'|'titleText'|'note'|'noteInput'|'noteSave';
export type CaptureScope = 'component'|'parent'|'page';
export type MaterialKind = 'component'|'image'|'text'|'file';
export type InspectionMode='runtime'|'html'|'css';
export type StructureDepth=number|'all';
export type StructureViewState={scope:'component'|'page';paint:boolean;labels:boolean};
export const initialStructureView:StructureViewState={scope:'component',paint:true,labels:false};
export type CssViewState={view:'tokens'|'classes';search:string;modifiedOnly:boolean};
export const initialCssView:CssViewState={view:'tokens',search:'',modifiedOnly:false};
export type ContextOrigin={subject:SubjectId;mode:InspectionMode;view:'overview'|'state'|'structure'|'tokens'|'classes';depth?:StructureDepth;structureScope?:'component'|'page';css?:CssViewState};
export type Material = {id:string;kind:MaterialKind;name:string;detail:string;content:string;subject?:SubjectId;origin?:ContextOrigin};
export const fixtureVersion='inspection-studio-v1.4';
export const subjects = {
  room:{name:'ReadingRoom',tag:'main',path:'ReadingRoom',source:'src/reading-room.tsx:18',size:'1200 × 760',description:'完整阅读页面',props:{collection:'local',theme:'quiet'},state:{connected:true}},
  pageHeader:{name:'ReadingHeader',tag:'header',path:'ReadingRoom / ReadingHeader',source:'src/reading-room.tsx:24',size:'1024 × 76',description:'页面页眉',props:{title:'Reading Room'},state:{visible:true}},
  pageIntro:{name:'RoomIntro',tag:'section',path:'ReadingRoom / RoomIntro',source:'src/reading-room.tsx:32',size:'1024 × 180',description:'页面介绍与插画',props:{image:'quiet-corner.svg'},state:{loaded:true}},
  shelf:{name:'EssayShelf',tag:'nav',path:'ReadingRoom / EssayShelf',source:'src/reading-room.tsx:44',size:'260 × 390',description:'文章目录',props:{articles:3},state:{active:'notice-small-things'}},
  pageFooter:{name:'ReadingFooter',tag:'footer',path:'ReadingRoom / ReadingFooter',source:'src/reading-room.tsx:112',size:'1024 × 60',description:'页面页脚',props:{year:2026},state:{visible:true}},
  article:{name:'ArticleReader',tag:'article',path:'ReadingRoom / ArticleReader',source:'src/reading-room.tsx:56',size:'672 × 428',description:'当前文章的阅读区域',props:{article:{id:'notice-small-things',title:'Notice the small things',category:'practice',minutes:6},read:false,note:''},state:{draft:'',saved:false,read:false}},
  heading:{name:'ArticleHeading',tag:'header',path:'ReadingRoom / ArticleReader / ArticleHeading',source:'src/reading-room.tsx:71',size:'588 × 168',description:'文章标题与导语',props:{title:'Notice the small things',description:'A short field guide to observing the everyday details that shape a useful product.'},state:{visible:true}},
  title:{name:'ArticleTitle',tag:'h2',path:'ReadingRoom / ArticleReader / ArticleHeading / ArticleTitle',source:'src/reading-room.tsx:74',size:'588 × 96',description:'文章标题',props:{children:'Notice the small things'},state:{visible:true}},
  titleTypography:{name:'TitleTypography',tag:'span',path:'ReadingRoom / ArticleReader / ArticleHeading / ArticleTitle / TitleTypography',source:'src/title.tsx:8',size:'588 × 96',description:'标题的排版包裹层',props:{variant:'display'},state:{visible:true}},
  titleLine:{name:'TitleLine',tag:'span',path:'ReadingRoom / ArticleReader / ArticleHeading / ArticleTitle / TitleTypography / TitleLine',source:'src/title.tsx:12',size:'230 × 48',description:'标题第一行',props:{line:1},state:{visible:true}},
  titleText:{name:'TitleText',tag:'span',path:'ReadingRoom / ArticleReader / ArticleHeading / ArticleTitle / TitleTypography / TitleLine / TitleText',source:'src/title.tsx:14',size:'230 × 48',description:'标题文字',props:{children:'Notice the'},state:{visible:true}},
  note:{name:'NoteComposer',tag:'form',path:'ReadingRoom / ArticleReader / NoteComposer',source:'src/reading-room.tsx:93',size:'588 × 156',description:'本次阅读的笔记编辑器',props:{maxLength:600,articleId:'notice-small-things'},state:{draft:'Make one modest improvement.',saved:false}},
  noteInput:{name:'NoteInput',tag:'textarea',path:'ReadingRoom / ArticleReader / NoteComposer / NoteInput',source:'src/reading-room.tsx:98',size:'588 × 60',description:'笔记输入区域',props:{maxLength:600,placeholder:'What would you like to take from this essay?'},state:{value:'',focused:false}},
  noteSave:{name:'SaveNoteButton',tag:'button',path:'ReadingRoom / ArticleReader / NoteComposer / SaveNoteButton',source:'src/reading-room.tsx:101',size:'96 × 32',description:'保存笔记按钮',props:{type:'submit',children:'Save note'},state:{disabled:false}},
} as const;
export const subjectOrder:SubjectId[]=['room','pageHeader','pageIntro','shelf','article','heading','title','titleTypography','titleLine','titleText','note','noteInput','noteSave','pageFooter'];
export const subjectParents:Record<SubjectId,SubjectId|null>={room:null,pageHeader:'room',pageIntro:'room',shelf:'room',pageFooter:'room',article:'room',heading:'article',title:'heading',titleTypography:'title',titleLine:'titleTypography',titleText:'titleLine',note:'article',noteInput:'note',noteSave:'note'};
/** @aiPurpose Resolve the explicit ancestor chain used by both page picking and structure navigation. @aiUsage Return root-to-leaf fixture identities; never infer runtime ownership from DOM alone. */
export function subjectAncestors(id:SubjectId):SubjectId[]{const path:SubjectId[]=[id];let parent=subjectParents[id];while(parent){path.unshift(parent);parent=subjectParents[parent];}return path;}
/** @aiPurpose Resolve one chosen screenshot target. @aiUsage Parent means immediate component parent, with ReadingRoom as the article's parent. */
export function captureTarget(subject:SubjectId,scope:CaptureScope){const parent=subjectParents[subject];const target=scope==='component'?subjects[subject]:scope==='parent'&&parent?subjects[parent]:null;const name=target?.name??'ReadingRoom';const size=target?.size??'1200 × 760';const [width,height]=size.split(' × ').map(Number);return {name,size,width,height};}
export const articleParagraphs = [
  'Good product work often begins with a small observation: a label that makes someone pause, a form that forgets their place, or a confirmation that arrives too late.',
  'Choose one ordinary task. Watch the sequence from the first question to the moment the person knows they are finished. Write down what happened before deciding what should change.',
  'Then make one modest improvement. Keep the surrounding context, explain the expected effect, and return to the original task.',
];
export const resourceFixtures:Material[]=[
  {id:'asset-cover',kind:'image',name:'quiet-corner.svg',detail:'页面图片 · 720 × 360',content:'/quiet-corner.svg'},
  {id:'asset-brief',kind:'file',name:'reading-notes.md',detail:'本地样本文件 · 0.3 KB',content:'# 阅读体验反馈\n\n调整标题与导语的留白；保留上下文，让操作始终可达。'},
  {id:'asset-style',kind:'file',name:'reading-room.css',detail:'页面样式 · 3.2 KB',content:'.article-reader {\n  padding: 32px;\n  background: #ffffff;\n}\n.article-reader h2 {\n  font-family: Georgia, serif;\n  line-height: 1.1;\n}'},
  {id:'asset-text',kind:'text',name:'Notice the small things',detail:'页面文字 · 文章导语',content:'A short field guide to observing the everyday details that shape a useful product.'},
];
export const initialDraft='这篇文章的标题和导语有些拥挤，希望增加留白，让阅读更轻松。';
