import{ft as e,it as t,mt as n,pt as r}from"./dist-B8ib4IvC.js";import{o as i}from"./context-DjMTJ4T0.js";import{n as a}from"./anchored-popover-CfPecWZc.js";var o=Object.prototype.toString;function s(e){return typeof e==`function`||o.call(e)===`[object Function]`}function c(e){var t=Number(e);return isNaN(t)?0:t===0||!isFinite(t)?t:(t>0?1:-1)*Math.floor(Math.abs(t))}var l=2**53-1;function u(e){var t=c(e);return Math.min(Math.max(t,0),l)}function d(e,t){var n=Array,r=Object(e);if(e==null)throw TypeError(`Array.from requires an array-like object - not null or undefined`);if(t!==void 0&&!s(t))throw TypeError(`Array.from: when provided, the second argument must be a function`);for(var i=u(r.length),a=s(n)?Object(new n(i)):Array(i),o=0,c;o<i;)c=r[o],t?a[o]=t(c,o):a[o]=c,o+=1;return a.length=i,a}function f(e){"@babel/helpers - typeof";return f=typeof Symbol==`function`&&typeof Symbol.iterator==`symbol`?function(e){return typeof e}:function(e){return e&&typeof Symbol==`function`&&e.constructor===Symbol&&e!==Symbol.prototype?`symbol`:typeof e},f(e)}function p(e,t){if(!(e instanceof t))throw TypeError(`Cannot call a class as a function`)}function m(e,t){for(var n=0;n<t.length;n++){var r=t[n];r.enumerable=r.enumerable||!1,r.configurable=!0,`value`in r&&(r.writable=!0),Object.defineProperty(e,_(r.key),r)}}function h(e,t,n){return t&&m(e.prototype,t),n&&m(e,n),Object.defineProperty(e,"prototype",{writable:!1}),e}function g(e,t,n){return t=_(t),t in e?Object.defineProperty(e,t,{value:n,enumerable:!0,configurable:!0,writable:!0}):e[t]=n,e}function _(e){var t=v(e,`string`);return f(t)==`symbol`?t:t+``}function v(e,t){if(f(e)!=`object`||!e)return e;var n=e[Symbol.toPrimitive];if(n!==void 0){var r=n.call(e,t||`default`);if(f(r)!=`object`)return r;throw TypeError(`@@toPrimitive must return a primitive value.`)}return(t===`string`?String:Number)(e)}var y=typeof Set>`u`?Set:function(){function e(){var t=arguments.length>0&&arguments[0]!==void 0?arguments[0]:[];p(this,e),g(this,`items`,void 0),this.items=t}return h(e,[{key:`add`,value:function(e){return this.has(e)===!1&&this.items.push(e),this}},{key:`clear`,value:function(){this.items=[]}},{key:`delete`,value:function(e){var t=this.items.length;return this.items=this.items.filter(function(t){return t!==e}),t!==this.items.length}},{key:`forEach`,value:function(e){var t=this;this.items.forEach(function(n){e(n,n,t)})}},{key:`has`,value:function(e){return this.items.indexOf(e)!==-1}},{key:`size`,get:function(){return this.items.length}}])}();function b(e){return e.localName??e.tagName.toLowerCase()}var x={article:`article`,aside:`complementary`,button:`button`,datalist:`listbox`,dd:`definition`,details:`group`,dialog:`dialog`,dt:`term`,fieldset:`group`,figure:`figure`,form:`form`,footer:`contentinfo`,h1:`heading`,h2:`heading`,h3:`heading`,h4:`heading`,h5:`heading`,h6:`heading`,header:`banner`,hr:`separator`,html:`document`,legend:`legend`,li:`listitem`,math:`math`,main:`main`,menu:`list`,nav:`navigation`,ol:`list`,optgroup:`group`,option:`option`,output:`status`,progress:`progressbar`,section:`region`,summary:`button`,table:`table`,tbody:`rowgroup`,textarea:`textbox`,tfoot:`rowgroup`,td:`cell`,th:`columnheader`,thead:`rowgroup`,tr:`row`,ul:`list`},S={caption:new Set([`aria-label`,`aria-labelledby`]),code:new Set([`aria-label`,`aria-labelledby`]),deletion:new Set([`aria-label`,`aria-labelledby`]),emphasis:new Set([`aria-label`,`aria-labelledby`]),generic:new Set([`aria-label`,`aria-labelledby`,`aria-roledescription`]),insertion:new Set([`aria-label`,`aria-labelledby`]),none:new Set([`aria-label`,`aria-labelledby`]),paragraph:new Set([`aria-label`,`aria-labelledby`]),presentation:new Set([`aria-label`,`aria-labelledby`]),strong:new Set([`aria-label`,`aria-labelledby`]),subscript:new Set([`aria-label`,`aria-labelledby`]),superscript:new Set([`aria-label`,`aria-labelledby`])};function C(e,t){return[`aria-atomic`,`aria-busy`,`aria-controls`,`aria-current`,`aria-description`,`aria-describedby`,`aria-details`,`aria-dropeffect`,`aria-flowto`,`aria-grabbed`,`aria-hidden`,`aria-keyshortcuts`,`aria-label`,`aria-labelledby`,`aria-live`,`aria-owns`,`aria-relevant`,`aria-roledescription`].some(function(n){var r;return e.hasAttribute(n)&&!((r=S[t])!=null&&r.has(n))})}function w(e,t){return C(e,t)}function T(e){var t=D(e);if(t===null||O.indexOf(t)!==-1){var n=E(e);if(O.indexOf(t||``)===-1||w(e,n||``))return n}return t}function E(e){var t=x[b(e)];if(t!==void 0)return t;switch(b(e)){case`a`:case`area`:case`link`:if(e.hasAttribute(`href`))return`link`;break;case`img`:return e.getAttribute(`alt`)===``&&!w(e,`img`)?`presentation`:`img`;case`input`:var n=e.type;switch(n){case`button`:case`image`:case`reset`:case`submit`:return`button`;case`checkbox`:case`radio`:return n;case`range`:return`slider`;case`email`:case`tel`:case`text`:case`url`:return e.hasAttribute(`list`)?`combobox`:`textbox`;case`search`:return e.hasAttribute(`list`)?`combobox`:`searchbox`;case`number`:return`spinbutton`;default:return null}case`select`:return e.hasAttribute(`multiple`)||e.size>1?`listbox`:`combobox`}return null}function D(e){var t=e.getAttribute(`role`);if(t!==null){var n=t.trim().split(` `)[0];if(n.length>0)return n}return null}var O=[`presentation`,`none`];function k(e){return e!==null&&e.nodeType===e.ELEMENT_NODE}function A(e){return k(e)&&b(e)===`caption`}function j(e){return k(e)&&b(e)===`input`}function M(e){return k(e)&&b(e)===`optgroup`}function N(e){return k(e)&&b(e)===`select`}function P(e){return k(e)&&b(e)===`table`}function F(e){return k(e)&&b(e)===`textarea`}function ee(e){var t=(e.ownerDocument===null?e:e.ownerDocument).defaultView;if(t===null)throw TypeError(`no window available`);return t}function te(e){return k(e)&&b(e)===`fieldset`}function ne(e){return k(e)&&b(e)===`legend`}function re(e){return k(e)&&b(e)===`slot`}function ie(e){return k(e)&&e.ownerSVGElement!==void 0}function ae(e){return k(e)&&b(e)===`svg`}function oe(e){return ie(e)&&b(e)===`title`}function I(e,t){if(k(e)&&e.hasAttribute(t)){var n=e.getAttribute(t).split(` `),r=e.getRootNode?e.getRootNode():e.ownerDocument;return n.map(function(e){return r.getElementById(e)}).filter(function(e){return e!==null})}return[]}function L(e,t){return k(e)?t.indexOf(T(e))!==-1:!1}function se(e){return e.trim().replace(/\s\s+/g,` `)}function ce(e,t){if(!k(e))return!1;if(e.hasAttribute(`hidden`)||e.getAttribute(`aria-hidden`)===`true`)return!0;var n=t(e);return n.getPropertyValue(`display`)===`none`||n.getPropertyValue(`visibility`)===`hidden`}function le(e){return L(e,[`button`,`combobox`,`listbox`,`textbox`])||R(e,`range`)}function R(e,t){if(!k(e))return!1;switch(t){case`range`:return L(e,[`meter`,`progressbar`,`scrollbar`,`slider`,`spinbutton`]);default:throw TypeError(`No knowledge about abstract role '${t}'. This is likely a bug :(`)}}function z(e,t){var n=d(e.querySelectorAll(t));return I(e,`aria-owns`).forEach(function(e){n.push.apply(n,d(e.querySelectorAll(t)))}),n}function ue(e){return N(e)?e.selectedOptions||z(e,`[selected]`):z(e,`[aria-selected="true"]`)}function de(e){return L(e,O)}function fe(e){return A(e)}function pe(e){return L(e,[`button`,`cell`,`checkbox`,`columnheader`,`gridcell`,`heading`,`label`,`legend`,`link`,`menuitem`,`menuitemcheckbox`,`menuitemradio`,`option`,`radio`,`row`,`rowheader`,`switch`,`tab`,`tooltip`,`treeitem`])}function me(e){return!1}function he(e){return j(e)||F(e)?e.value:e.textContent||``}function B(e){var t=e.getPropertyValue(`content`);return/^["'].*["']$/.test(t)?t.slice(1,-1):``}function V(e){var t=b(e);return t===`button`||t===`input`&&e.getAttribute(`type`)!==`hidden`||t===`meter`||t===`output`||t===`progress`||t===`select`||t===`textarea`}function H(e){if(V(e))return e;var t=null;return e.childNodes.forEach(function(e){if(t===null&&k(e)){var n=H(e);n!==null&&(t=n)}}),t}function ge(e){if(e.control!==void 0)return e.control;var t=e.getAttribute(`for`);return t===null?H(e):e.ownerDocument.getElementById(t)}function _e(e){var t=e.labels;if(t===null)return t;if(t!==void 0)return d(t);if(!V(e))return null;var n=e.ownerDocument;return d(n.querySelectorAll(`label`)).filter(function(t){return ge(t)===e})}function ve(e){var t=e.assignedNodes();return t.length===0?d(e.childNodes):t}function U(e){var t=arguments.length>1&&arguments[1]!==void 0?arguments[1]:{},n=new y,r=typeof Map>`u`?void 0:new Map,i=ee(e),a=t.compute,o=a===void 0?`name`:a,s=t.computedStyleSupportsPseudoElements,c=s===void 0?t.getComputedStyle!==void 0:s,l=t.getComputedStyle,u=l===void 0?i.getComputedStyle.bind(i):l,f=t.hidden,p=f!==void 0&&f,m=function(e,t){if(t!==void 0)throw Error(`use uncachedGetComputedStyle directly for pseudo elements`);if(r===void 0)return u(e);var n=r.get(e);if(n)return n;var i=u(e,t);return r.set(e,i),i};function h(e,t){var n=``;if(k(e)&&c&&(n=`${B(u(e,`::before`))} ${n}`),(re(e)?ve(e):d(e.childNodes).concat(I(e,`aria-owns`))).forEach(function(e){var r=x(e,{isEmbeddedInLabel:t.isEmbeddedInLabel,isReferenced:!1,recursion:!0}),i=(k(e)?m(e).getPropertyValue(`display`):`inline`)===`inline`?``:` `;n+=`${i}${r}${i}`}),k(e)&&c){var r=B(u(e,`::after`));n=`${n} ${r}`}return n.trim()}function g(e,t){var r=e.getAttributeNode(t);return r!==null&&!n.has(r)&&r.value.trim()!==``?(n.add(r),r.value):null}function _(e){return k(e)?g(e,`title`):null}function v(e){if(!k(e))return null;if(te(e)){n.add(e);for(var t=d(e.childNodes),r=0;r<t.length;r+=1){var i=t[r];if(ne(i))return x(i,{isEmbeddedInLabel:!1,isReferenced:!1,recursion:!1})}}else if(P(e)){n.add(e);for(var a=d(e.childNodes),o=0;o<a.length;o+=1){var s=a[o];if(A(s))return x(s,{isEmbeddedInLabel:!1,isReferenced:!1,recursion:!1})}}else if(ae(e)){n.add(e);for(var c=d(e.childNodes),l=0;l<c.length;l+=1){var u=c[l];if(oe(u))return u.textContent}return null}else if(b(e)===`img`||b(e)===`area`){var f=g(e,`alt`);if(f!==null)return f}else if(M(e)){var p=g(e,`label`);if(p!==null)return p}if(j(e)&&(e.type===`button`||e.type===`submit`||e.type===`reset`)){var m=g(e,`value`);if(m!==null)return m;if(e.type===`submit`)return`Submit`;if(e.type===`reset`)return`Reset`}var _=_e(e);if(_!==null&&_.length!==0)return n.add(e),d(_).map(function(e){return x(e,{isEmbeddedInLabel:!0,isReferenced:!1,recursion:!0})}).filter(function(e){return e.length>0}).join(` `);if(j(e)&&e.type===`image`){var v=g(e,`alt`);if(v!==null)return v;var y=g(e,`title`);return y===null?`Submit Query`:y}if(L(e,[`button`])){var S=h(e,{isEmbeddedInLabel:!1,isReferenced:!1});if(S!==``)return S}return null}function x(e,t){if(n.has(e))return``;if(!p&&ce(e,m)&&!t.isReferenced)return n.add(e),``;var r=k(e)?e.getAttributeNode(`aria-labelledby`):null,i=r!==null&&!n.has(r)?I(e,`aria-labelledby`):[];if(o===`name`&&!t.isReferenced&&i.length>0)return n.add(r),i.map(function(e){return x(e,{isEmbeddedInLabel:t.isEmbeddedInLabel,isReferenced:!0,recursion:!1})}).join(` `);var a=t.recursion&&le(e)&&o===`name`;if(!a){var s=(k(e)&&e.getAttribute(`aria-label`)||``).trim();if(s!==``&&o===`name`)return n.add(e),s;if(!de(e)){var c=v(e);if(c!==null)return n.add(e),c}}if(L(e,[`menu`]))return n.add(e),``;if(a||t.isEmbeddedInLabel||t.isReferenced){if(L(e,[`combobox`,`listbox`])){n.add(e);var l=ue(e);return l.length===0?j(e)?e.value:``:d(l).map(function(e){return x(e,{isEmbeddedInLabel:t.isEmbeddedInLabel,isReferenced:!1,recursion:!0})}).join(` `)}if(R(e,`range`))return n.add(e),e.hasAttribute(`aria-valuetext`)?e.getAttribute(`aria-valuetext`):e.hasAttribute(`aria-valuenow`)?e.getAttribute(`aria-valuenow`):e.getAttribute(`value`)||``;if(L(e,[`textbox`]))return n.add(e),he(e)}if(pe(e)||k(e)&&t.isReferenced||fe(e)||me(e)){var u=h(e,{isEmbeddedInLabel:t.isEmbeddedInLabel,isReferenced:!1});if(u!==``)return n.add(e),u}if(e.nodeType===e.TEXT_NODE)return n.add(e),e.textContent||``;if(t.recursion)return n.add(e),h(e,{isEmbeddedInLabel:t.isEmbeddedInLabel,isReferenced:!1});var f=_(e);return f===null?(n.add(e),``):(n.add(e),f)}return se(x(e,{isEmbeddedInLabel:!1,isReferenced:o===`description`,recursion:!1}))}function W(e){"@babel/helpers - typeof";return W=typeof Symbol==`function`&&typeof Symbol.iterator==`symbol`?function(e){return typeof e}:function(e){return e&&typeof Symbol==`function`&&e.constructor===Symbol&&e!==Symbol.prototype?`symbol`:typeof e},W(e)}function G(e,t){var n=Object.keys(e);if(Object.getOwnPropertySymbols){var r=Object.getOwnPropertySymbols(e);t&&(r=r.filter(function(t){return Object.getOwnPropertyDescriptor(e,t).enumerable})),n.push.apply(n,r)}return n}function K(e){for(var t=1;t<arguments.length;t++){var n=arguments[t]==null?{}:arguments[t];t%2?G(Object(n),!0).forEach(function(t){ye(e,t,n[t])}):Object.getOwnPropertyDescriptors?Object.defineProperties(e,Object.getOwnPropertyDescriptors(n)):G(Object(n)).forEach(function(t){Object.defineProperty(e,t,Object.getOwnPropertyDescriptor(n,t))})}return e}function ye(e,t,n){return t=be(t),t in e?Object.defineProperty(e,t,{value:n,enumerable:!0,configurable:!0,writable:!0}):e[t]=n,e}function be(e){var t=xe(e,`string`);return W(t)==`symbol`?t:t+``}function xe(e,t){if(W(e)!=`object`||!e)return e;var n=e[Symbol.toPrimitive];if(n!==void 0){var r=n.call(e,t||`default`);if(W(r)!=`object`)return r;throw TypeError(`@@toPrimitive must return a primitive value.`)}return(t===`string`?String:Number)(e)}function Se(e){var t=arguments.length>1&&arguments[1]!==void 0?arguments[1]:{},n=I(e,`aria-describedby`).map(function(e){return U(e,K(K({},t),{},{compute:`description`}))}).join(` `);if(n===``){var r=e.getAttribute(`aria-description`);n=r===null?``:r}if(n===``){var i=e.getAttribute(`title`);n=i===null?``:i}return n}function Ce(e){return L(e,[`caption`,`code`,`deletion`,`emphasis`,`generic`,`insertion`,`none`,`paragraph`,`presentation`,`strong`,`subscript`,`superscript`])}function we(e){var t=arguments.length>1&&arguments[1]!==void 0?arguments[1]:{};return Ce(e)?``:U(e,t)}function Te(e){var t=arguments.length>1&&arguments[1]!==void 0?arguments[1]:{},n=t.getComputedStyle,r=n===void 0?e.ownerDocument.defaultView?.getComputedStyle:n,i=t.isSubtreeInaccessible,a=i===void 0?Ee:i;if(typeof r!=`function`)throw TypeError(`Owner document of the element needs to have an associated window.`);if(r(e).visibility===`hidden`)return!0;for(var o=e;o;){if(a(o,{getComputedStyle:r}))return!0;o=o.parentElement}return!1}function Ee(e){var t=(arguments.length>1&&arguments[1]!==void 0?arguments[1]:{}).getComputedStyle,n=t===void 0?e.ownerDocument.defaultView?.getComputedStyle:t;if(typeof n!=`function`)throw TypeError(`Owner document of the element needs to have an associated window.`);return e.hidden===!0||e.getAttribute(`aria-hidden`)===`true`||n(e).display===`none`}var De=`script,style,noscript,template`,Oe=`input,textarea,select,[contenteditable]:not([contenteditable="false"])`,ke=[`id`,`for`,`type`,`alt`,`title`,`href`,`multiple`,`size`,`hidden`,`disabled`,`inert`,`tabindex`,`contenteditable`,`scope`],q=[`aria-labelledby`,`aria-describedby`,`aria-owns`],Ae=r.filter(e=>e===`role`||e.startsWith(`aria-`)),J=(e,t)=>e.replace(/\s+/g,` `).trim().slice(0,t);function je(e,t,i,a={}){let o=e.ownerDocument,s=o.defaultView,c=o.implementation.createHTMLDocument(``);c.replaceChildren(),Object.defineProperty(c,"defaultView",{value:s});let l=new Map,u=new Map,d=new Set,f=new Set,p=new Map,m=new Map,h=[],g=a.maxNodes??1e3,_=0,v=16e3,y=0,b=!1,x=e=>t.add(`DOM accessibility: ${e}`);x(`computed from bounded DOM facts, not the native browser accessibility tree; CSS generated content and control/editor values are omitted.`);function S(e){return f.has(e)?!0:_===g?(b=!0,x(`projection truncated at ${g} visited nodes.`),!1):(f.add(e),_++,!0)}function C(e){let t=[];for(let n=e;n;n=n.parentElement){if(t.length===32){b=!0,x(`ancestor proof unavailable beyond 32 levels; affected facts omitted.`);return}if(n.ownerDocument!==o||n.getRootNode()!==o||i(n)||n.matches(De)){x(`tool UI, executable content and embedded documents are excluded from semantic references.`);return}t.push(n)}return t}function w(e,t){let n=e.getAttribute(t);return n!==null&&n.length>512&&x(`attribute values truncated at 512 characters.`),n?.slice(0,512)??null}function E(e){let t=l.get(e);if(t)return t;let n=C(e);if(n){for(let e of n.reverse()){if(l.has(e))continue;if(!S(e))return;let t=c.createElementNS(e.namespaceURI,e.localName);for(let n of[...ke,...Ae]){let r=w(e,n);if(r!==null){if(q.includes(n)){let e=r.trim().split(/\s+/).filter(Boolean);e.length>8&&x(`ID references truncated at 8 per attribute.`),r=e.slice(0,8).join(` `)}t.setAttribute(n,n===`href`?`#`:r)}}l.set(e,t),u.set(t,e),h.push(e);let n=e.parentElement?l.get(e.parentElement):c,r=n.lastElementChild,i=r&&u.get(r),a=i&&e.compareDocumentPosition(i)&4?Array.from(n.children).find(t=>e.compareDocumentPosition(u.get(t))&4)??null:null;n.insertBefore(t,a)}return l.get(e)}}function D(e,t=0){if(d.has(e))return;let n=E(e);if(n){if(d.add(e),e.matches(`iframe,frame,object,embed`))x(`embedded document interiors omitted.`);else if(!C(e).some(e=>e.matches(Oe))){if(t===32)e.firstChild&&(b=!0,x(`subtree truncated at depth 32.`));else for(let r=e.firstChild;r&&S(r);r=r.nextSibling)if(r.nodeType===1){D(r,t+1);let e=l.get(r);e?.parentNode===n&&n.appendChild(e)}else if(r.nodeType===3){let e=r.nodeValue??``;e.length>v&&x(`projection text truncated at 16000 characters.`),v&&n.appendChild(c.createTextNode(e.slice(0,v))),v=Math.max(0,v-e.length)}}}}a.priority&&D(a.priority),D(e);for(let e=0;e<h.length;e++){let t=h[e],n=l.get(t),r=[];for(let e of q)for(let t of(n.getAttribute(e)??``).split(/\s+/).filter(Boolean)){if(y===64){x(`reference traversal truncated at 64 targets.`);break}y++;let e=o.getElementById(t);e&&r.push(e)}let i=t.labels;if(i){i.length>8&&x(`native labels truncated at 8.`);for(let e=0;e<Math.min(i.length,8);e++){if(y===64){x(`reference traversal truncated at 64 targets.`);break}y++,r.push(i[e])}}for(let e of r)D(e)}let O=e=>{let t=p.get(e);if(!t){let n=u.get(e);t=s.getComputedStyle(n),p.set(e,t)}return t},k={getComputedStyle:O,computedStyleSupportsPseudoElements:!1};function A(e){return Te(e,{getComputedStyle:O})||e.closest(`[inert]`)!==null}function j(e){let t=m.get(e);if(t)return t;let n=l.get(e);if(!n)return x(`element outside the permitted projection; semantic facts omitted.`),{tag:e.localName};let r=T(n)??``;r.length>256&&x(`roles truncated at 256 characters.`);let i=J(r,256),a=A(n)?``:we(n,k);n.localName===`input`&&[`submit`,`reset`].includes(n.getAttribute(`type`)??``)&&!n.hasAttribute(`aria-label`)&&!n.hasAttribute(`aria-labelledby`)&&(a=``),a.length>256&&x(`accessible names truncated at 256 characters.`),a=J(a,256);let o={tag:e.localName,...i?{role:i}:{},...a?{name:a}:{}};return m.set(e,o),o}function M(e){let t=l.get(e);if(!t)return;let i=Se(t,k);i.length>512&&x(`accessible descriptions truncated at 512 characters.`),i=J(i,512);let a={};for(let t of r){let r=t===`href`?e.getAttribute(t):w(e,t);if(t===`href`&&r!==null){if(!r.trim()||r.trim().startsWith(`#`))continue;if(r.length>2048){x(`oversized semantic href omitted.`);continue}try{let e=new URL(r,o.baseURI);if(![`http:`,`https:`].includes(e.protocol)){x(`unsupported semantic href omitted.`);continue}(e.username||e.password||e.search||e.hash)&&x(`semantic href credentials, query and fragment omitted.`),e.username=``,e.password=``,e.search=``,e.hash=``,r=e.href}catch{x(`invalid semantic href omitted.`);continue}}if(r!==null){if(!n(t,r)){x(`unsupported semantic ${t} omitted.`);continue}if(Object.keys(a).length===32){x(`supplied attributes truncated at 32 entries.`);break}a[t]=r}}let c=A(t),u=e.matches(`:disabled`),d=e instanceof s.HTMLElement&&e.isContentEditable,f=e.matches(`a[href],area[href],button,input:not([type="hidden"]),select,textarea,iframe,summary,audio[controls],video[controls]`),p=e.getAttribute(`tabindex`),m=!c&&!u&&(f||d||p!==null&&/^[+-]?\d+$/.test(p.trim()));return{...i?{description:i}:{},attributes:a,hidden:c,focusable:m}}let N=new Map;function P(e,t){let n=l.get(e);if(!n)return``;let r=t?void 0:N.get(n);if(r!==void 0)return r;let i=``;for(let e of Array.from(n.childNodes)){let n=e.nodeType===1?u.get(e):void 0;if(i+=` `+(e.nodeType===3?e.nodeValue??``:n&&!t?.has(n)?P(n,t):``),i.length>512)break}return i=J(i,256),t||N.set(n,i),i}function F(e){let t=l.get(e);return t?J(Array.from(t.childNodes).filter(e=>e.nodeType===3).map(e=>e.nodeValue??``).join(` `),256):``}return{summary:j,accessibility:M,content:P,ownContent:F,elements:[...l.keys()],truncated:b}}var Me=new Set([`button`,`link`,`checkbox`,`radio`,`switch`,`textbox`,`searchbox`,`combobox`,`listbox`,`menuitem`,`menuitemcheckbox`,`menuitemradio`,`slider`,`spinbutton`,`tab`,`treeitem`]),Ne=new Set([`main`,`navigation`,`complementary`,`banner`,`contentinfo`,`region`,`form`,`dialog`,`alertdialog`,`group`,`list`,`table`,`row`,`cell`,`columnheader`,`rowheader`,`article`,`status`,`alert`]),Pe=`p,pre,blockquote,code,address`,Fe=[`onclick`,`onkeydown`,`onkeyup`,`oninput`,`onchange`,`onsubmit`,`onpointerdown`,`onmousedown`],Ie=[`aria-label`,`aria-labelledby`,`itemprop`,`itemtype`,`data-component`,`data-section`],Le=(e,t=256)=>e.replace(/\s+/g,` `).trim().slice(0,t);function Re(e){let{root:t,selected:n}=e,r=new Set([`DOM content grouping is heuristic, not Runtime components or the native browser accessibility tree.`,`Frame/shadow interiors, tool UI, executable content and form/editor values are omitted.`,`Interaction hints use native controls, supplied roles/focus/attributes and observable DOM handlers; ordinary DOM cannot enumerate every addEventListener listener.`]),i=je(t,r,e.isExcluded,{maxNodes:e.maxNodes,...n?{priority:n}:{}}),a=i.elements.filter(n=>t.contains(n)&&!e.isExcluded(n));if(a.sort((e,t)=>e===t?0:e.compareDocumentPosition(t)&4?-1:1),n&&!a.includes(n))throw Error(`Selected HTML path exceeds the bounded DOM/ancestor proof.`);let o=[],s=new Map;for(let t of a){let n=i.summary(t),r={element:t,id:e.register(t),children:[],...n.name?{name:n.name}:{},...n.role?{role:n.role}:{},text:i.content(t),action:!1,headings:0,actionCount:0,headedGroup:!1,plainGroup:!1,semantic:!1,folded:!1,level:0,rawLevel:0},a=t.parentElement&&s.get(t.parentElement);a&&(r.parent=a,a.children.push(r)),s.set(t,r),o.push(r)}for(let e=o.length-1;e>=0;e--){let t=o[e],{element:n,children:r,role:a,text:s}=t,c=Fe.some(e=>n.hasAttribute(e)||typeof n[e]==`function`);t.action=Me.has(a??``)||n.matches(`button,a[href],area[href],input:not([type="hidden"]),select,textarea,summary,audio[controls],video[controls],[tabindex],[contenteditable]:not([contenteditable="false"])`)||c,t.headings=Math.min(2,+(a===`heading`)+r.reduce((e,t)=>e+t.headings,0)),t.actionCount=Math.min(2,Number(t.action)+r.reduce((e,t)=>e+t.actionCount,0));let l=!t.action&&r.length>1&&t.headings>0&&t.actionCount>0&&!r.some(e=>e.headedGroup),u=!t.action&&r.length>1&&t.actionCount>0&&r.filter(e=>e.text&&!e.actionCount).length>=2&&!r.some(e=>e.plainGroup);t.headedGroup=l||r.some(e=>e.headedGroup),t.plainGroup=u||r.some(e=>e.plainGroup);let d=Ie.some(e=>n.hasAttribute(e)),f=n.matches(Pe)&&!!s,p=!!i.ownContent(n)&&!r.length&&!t.parent?.element.matches(Pe);t.semantic=t.action||a===`heading`||a===`img`||Ne.has(a??``)||d||f||p||l||u,n.matches(`html,body`)&&(t.semantic=!1),t.action||d||a&&![`generic`,`none`,`presentation`].includes(a)||f||r.length!==1||i.ownContent(n)||(t.semantic=!1)}for(let e of o)(e.parent?.folded||e.role===`listitem`&&!e.actionCount&&!e.headings)&&(e.folded=!0),e.folded&&(e.semantic=!1);let c=new Set;for(let e=n?s.get(n):void 0;e;e=e.parent)c.add(e);let l=new Set;for(let i of o){i.level=(i.parent?.level??0)+Number(i.semantic||i.element===n),i.rawLevel=(i.parent?.rawLevel??0)+1;let a=(e.technical?i.rawLevel:i.level)<=e.depth;c.has(i)||a&&(e.technical||i.semantic||i.element===t)?l.add(i):(e.technical||i.semantic)&&!a&&r.add(`Descendants omitted by the requested meaningful/DOM depth.`)}let u={basis:`dom-derived`,capturedAt:e.capturedAt,truncated:i.truncated,gaps:[],nodes:o.filter(e=>l.has(e)).map(e=>({id:e.id,...e.parent?{parentId:e.parent.id}:{},tag:e.element.localName,label:``,semantic:e.semantic,childCount:e.element.childElementCount,provenance:`dom-derived`}))},d=e.labelBoundary?.(u),f=new Set([...l].filter(e=>!d||d.has(e.id)).map(e=>e.element)),p=[];for(let e of o){if(!l.has(e))continue;let{element:t,children:n,role:a}=e,o=i.content(t,f);if(a===`list`){let e=n.filter(e=>e.role===`listitem`&&e.folded&&!f.has(e.element));e.length&&(o=[i.content(t,new Set([...f,...e.map(e=>e.element)])),`${t.childElementCount} items: ${e.slice(0,6).map(e=>Le(e.text,48)).join(`; `)}${e.length>6?`; …`:``}`].filter(Boolean).join(` `))}let s=!([`aria-label`,`aria-labelledby`,`alt`,`title`].some(e=>t.hasAttribute(e))||t.labels?.length)&&e.name===e.text&&o!==e.text?void 0:e.name,c=[a&&a!==t.localName?a:``,s?JSON.stringify(s):``,o&&o!==s?o:``].filter(Boolean).join(` · `),u=Le(`<${t.localName}>${c?` `+c:``}`);c.length+t.localName.length+3>256&&r.add(`Structure labels/content truncated at 256 characters.`);let d=e.parent;for(;d&&!l.has(d);)d=d.parent;let m=t.getBoundingClientRect(),h=t.ownerDocument.defaultView?.visualViewport,g={x:m.x,y:m.y,width:m.width,height:m.height},_=Object.values(g).every(Number.isFinite)&&g.width>0&&g.height>0&&(!h||h.scale===1&&h.offsetLeft===0&&h.offsetTop===0);_||r.add(`Some elements have unavailable or unsupported geometry.`),p.push({id:e.id,...d?{parentId:d.id}:{},label:u,...t.localName.length<=128?{tag:t.localName}:{},semantic:e.semantic,childCount:t.childElementCount,provenance:`dom-derived`,..._?{box:g}:{}})}return i.truncated&&r.add(`DOM traversal truncated at budget ${e.maxNodes} or the bounded ancestor depth.`),{basis:`dom-derived`,capturedAt:e.capturedAt,nodes:p,truncated:i.truncated,gaps:[...r]}}var ze=`[data-dancingai-component-overview],[data-dancingai-extension-overlay],[data-dancingai-issue-markers],[data-dancingai-review-control-host],[data-dai-react-page-control-host],[data-dancingai-page-tools],[data-dancingai-overlay-root],[data-dancingai-screenshot-sandbox]`,Be=`script,style,noscript,template,head`;function Ve(t){let n=t.document,r=n.defaultView,a=r?.location.href;if(Z(n),!t.scopeId.trim()||t.scopeId.length>400)throw Error(`HTML inspection requires an admitted scopeId.`);let o=Math.min(2e3,Math.max(1,Math.floor(t.maxNodes??1e3)));if(!Number.isFinite(o))throw Error(`Invalid HTML node budget.`);let s=!1,c=0,l=new WeakMap,u=new Map;function d(){return!s&&!!r&&r.document===n&&r.location.href===a&&t.isPagePermitted()}function f(e){if(e?.aborted)throw new DOMException(`HTML inspection aborted.`,`AbortError`);if(!d())throw Error(`HTML inspection scope is no longer current.`)}function p(e){for(let n=e;n;n=n.parentElement)if(n.matches(ze)||t.isToolUiTarget?.(n))return!0;return!1}function m(e){return e.ownerDocument===n&&e.isConnected&&e.getRootNode()===n&&!e.closest(Be)&&!p(e)}function h(e){if(f(),!m(e))throw Error(`Select a connected, non-tool element in the admitted Document.`);let n=l.get(e);return n||(n=`${t.scopeId}:html:${++c}`,l.set(e,n),u.set(n,new WeakRef(e))),n}function g(e){if(!d())return;let t=u.get(e)?.deref();if(!t||!m(t))u.delete(e);else return t}function _(e,t,r=!1){f();let a=e.selectedId===void 0?void 0:g(e.selectedId);if(e.selectedId!==void 0&&!a)throw Error(`Selected HTML target is unavailable in this scope.`);let s=e.rootId?g(e.rootId):n.body??n.documentElement;if(!s||!m(s))throw Error(`HTML structure root is unavailable in this scope.`);if(a&&!s.contains(a)){if(e.rootId)throw Error(`Selected HTML target is outside the requested root.`);s=n.documentElement}let c=e.depth??1;if(!Number.isInteger(c)||c<1)throw Error(`Depth must be a positive integer.`);let l=Re({root:s,...a?{selected:a}:{},depth:c,technical:e.technical??!1,maxNodes:o,capturedAt:t,isExcluded:e=>p(e)||!!e.closest(Be),register:h,...r?{labelBoundary:t=>{let n=i(t,e.selectedId);return new Set(n.nodes.filter(e=>e.semantic!==!1||e.id===n.selectedId).map(e=>e.id))}}:{}});return f(),l}return{kind:`html`,scopeId:t.scopeId,isCurrent:d,registerElement:h,resolveElement:g,async readStructure(e){let t=_(e,new Date().toISOString());if(await Promise.resolve(),f(),e.selectedId!==void 0&&!g(e.selectedId))throw Error(`Selected HTML target changed during observation.`);return t},async capture(r,a){f(a);let o=g(r);if(!o)throw Error(`HTML capture target is unavailable in this scope.`);let s=qe(o,{document:n,isPagePermitted:d,isToolUiTarget:p}),c=i(_({depth:e,technical:!0,selectedId:r},s.capturedAt,!0),r);if(await Promise.resolve(),f(a),g(r)!==o)throw Error(`HTML capture target changed during observation.`);let l=[];if(t.captureVisual)try{let e=o.parentElement,n=await t.captureVisual({element:o,...e&&m(e)?{parent:e}:{},...a?{signal:a}:{}});f(a),l=n.visual,s={...s,gaps:[...s.gaps,...n.gaps]}}catch(e){f(a),s={...s,gaps:[...s.gaps,`Visual capture unavailable: ${e instanceof Error?e.message:`capture failed`}`]}}else s={...s,gaps:[...s.gaps,`Selected, parent and page images unavailable: no screenshot host supplied.`]};if(f(a),g(r)!==o)throw Error(`HTML capture target changed during visual observation.`);return{snapshot:s,structure:c,...l.length?{visual:l}:{}}},dispose(){s=!0,u.clear(),l=new WeakMap}}}var He=`script,style,noscript,template,input,textarea,select,[contenteditable]:not([contenteditable="false"])`,Y=4e3,Ue=(e,t=256)=>e.replace(/\s+/g,` `).trim().slice(0,t),We=e=>`"`+e.replace(/["\\\n\r\f\0]/g,e=>`\\${e.codePointAt(0).toString(16)} `)+`"`;function X(e,t){for(let n=e;n;n=n.parentElement)if(t.isToolUiTarget?.(n))return!0;return!1}function Ge(e,t,n){if(e.closest(He)||X(e,n))return``;let r=e.ownerDocument.createTreeWalker(e,5,{acceptNode(e){return e.nodeType===1&&(e.matches(He)||X(e,n))?2:1}}),i=``,a=0,o;for(;o=r.nextNode();){if(++a>1e3){t.add(`DOM traversal truncated at 1000 nodes.`);break}if(o.nodeType===3&&(i+=(o.nodeValue??``).slice(0,Y-i.length)),i.length>=Y){t.add(`Text truncated at 4000 characters.`);break}}return Ue(i,Y)}function Z(e){let t=e.defaultView;if(!t||t.document!==e)throw Error(`The original Document is no longer current.`);let n=t.location.href,r=new URL(n);if(![`http:`,`https:`].includes(r.protocol)){if(t.parent===t||!/^(about:blank|about:srcdoc|blob:)/.test(n))throw Error(`Only HTTP(S) and embedded blank/srcdoc/blob Documents are supported.`);if(r=new URL(e.baseURI),![`http:`,`https:`].includes(r.protocol)&&n.startsWith(`blob:`)&&(r=new URL(n.slice(5))),![`http:`,`https:`].includes(r.protocol))throw Error(`The embedded Document has no HTTP(S) hosting address.`)}return r.username=``,r.password=``,r.search=``,r.hash=``,{url:r.href,title:Ue(e.title,512),...n!==t.location.origin+t.location.pathname&&!/^https?:/.test(n)?{documentUrl:n.slice(0,4096)}:{}}}function Ke(e,n){let r=n.defaultView,i=e.getAttribute(`id`);if(!r||r.document!==n||r.top!==r||!i||!e.isConnected||e.getRootNode()!==n)return;let a=t.safeParse({pageUrl:r.location.href,domId:i});if(a.success&&n.querySelectorAll(`[id=${We(i)}]`).length===1)return a.data}function qe(e,t){let n=t.document,r=n.defaultView;if(!t.isPagePermitted())throw Error(`Page access is not permitted.`);if(!r||r.document!==n)throw Error(`Only the current admitted Document is supported.`);let i=Z(n);if(e.ownerDocument!==n||!e.isConnected||e.getRootNode()!==n)throw Error(`Select a connected element in the original document; other documents and shadow interiors need their own admitted scope.`);if(X(e,t))throw Error(`Tool UI cannot be captured as page context.`);let a=new Set([`DOM-derived semantics are partial, not the browser accessibility tree or a source-code mapping.`,`Text omits form/editor values and executable content; it does not prove rendered visibility.`,`Locators and viewport coordinates describe this observation, not identity across navigation. Recheck matches before reuse.`,`Frame and shadow interiors are not traversed.`]),o=new URL(r.location.href);(o.username||o.password||o.search||o.hash)&&a.add(`URL credentials, query and fragment omitted.`),o.username=``,o.password=``,o.search=``,o.hash=``;let s=[];for(let t of[`data-testid`,`id`]){let r=e.getAttribute(t);if(r&&r.length<=256){let e=`[${t}=${We(r)}]`;s.push({kind:`css`,value:e,matches:n.querySelectorAll(e).length})}}if(!s.some(e=>e.matches===1)){let t=[],i=e;for(;i&&t.length<32;){let e=1;for(let t=i.previousElementSibling;t;t=t.previousElementSibling)t.localName===i.localName&&e++;let n=r.CSS?.escape?r.CSS.escape(i.localName):i.localName.replace(/[^a-zA-Z0-9_-]/g,e=>`\\${e.codePointAt(0).toString(16)} `);t.unshift(`${n}:nth-of-type(${e})`),i=i.parentElement}if(i)a.add(`CSS ancestor path omitted beyond 32 levels.`);else{let e=t.join(` > `);s.push({kind:`css`,value:e,matches:n.querySelectorAll(e).length})}}let c=t.omitFeedbackAnchor?void 0:Ke(e,n),l=je(e,a,e=>t.isToolUiTarget?.(e)??!1),u=l.summary(e),d=l.accessibility(e),f=Ge(e,a,t),p=[],m=0;for(let n=e.firstElementChild;n;n=n.nextElementSibling){if(++m>100||p.length===20){a.add(`Direct children truncated at 20; this is not a complete page tree.`);break}if(!n.matches(`script,style,noscript,template`)&&!X(n,t)){let e=l.content(n);p.push({...l.summary(n),...e?{text:e}:{}})}}let h=e.getBoundingClientRect(),g={x:h.x,y:h.y,width:h.width,height:h.height},_=Object.values(g).every(Number.isFinite)&&(!r.visualViewport||r.visualViewport.scale===1&&r.visualViewport.offsetLeft===0&&r.visualViewport.offsetTop===0);if(_||a.add(`Geometry omitted: unsupported viewport transform or invalid bounds.`),!t.isPagePermitted()||r.document!==n||e.ownerDocument!==n||!e.isConnected||e.getRootNode()!==n||X(e,t))throw Error(`Page access or selection changed during observation.`);return{kind:`element`,basis:`dom-derived`,page:i,...c?{feedbackAnchor:c}:{},capturedAt:new Date().toISOString(),element:{...u,text:f},...d?{accessibility:d}:{},children:p,..._?{rect:g}:{},viewport:{width:r.innerWidth,height:r.innerHeight,scrollX:r.scrollX,scrollY:r.scrollY},locators:s,gaps:[...a]}}function Je(e){let t=e;for(;t;){if(t.classList.contains(`hui-root`))return t;let e=t.getRootNode();t=t.parentElement??(e.nodeType===11?e.host:null)}}function Ye(e,t){let n=Je(t);if(!n||n===e)return{dispose(){}};let r=()=>{let t=n.getAttribute(`data-hui-theme`)??`light`;e.dataset.huiTheme!==t&&(e.dataset.huiTheme=t)};r();let i=new e.ownerDocument.defaultView.MutationObserver(r);return i.observe(n,{attributes:!0,attributeFilter:[`data-hui-theme`]}),{dispose(){i.disconnect()}}}function Xe(e,t={}){let n=e.ownerDocument,r=n.defaultView,i=t.durationMs??2e3;if(!r||typeof e.showPopover!=`function`)throw TypeError(`A live Document with native Popover API is required`);if(!Number.isFinite(i)||i<=0)throw TypeError(`Notice duration must be finite and positive`);if(t.offset!==void 0&&(!Number.isFinite(t.offset)||t.offset<0))throw TypeError(`Notice offset must be finite and nonnegative`);let o=!1,s,c,l;function u(){l!==void 0&&r.clearTimeout(l),l=void 0,c?.dispose(),c=void 0,s?.matches(`:popover-open`)&&s.hidePopover(),s?.remove(),s=void 0}return{show(d){if(u(),o||!d||!e.isConnected)return;let f=e.closest(`.hui-root`);if(!f)throw TypeError(`Transient notice requires an anchor within a Surface`);s=n.createElement(`div`),s.className=`hui-transient-notice`,s.setAttribute(`popover`,`manual`),s.setAttribute(`role`,`status`),s.setAttribute(`aria-live`,`polite`),s.setAttribute(`aria-atomic`,`true`),f.append(s),s.textContent=d,s.showPopover(),c=a(e,s,{...t,placement:t.placement??`top-end`},u),c.refresh(),s&&(l=r.setTimeout(u,i))},clear:u,dispose(){o||=(u(),!0)}}}var Ze={xmlns:`http://www.w3.org/2000/svg`,width:24,height:24,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,"stroke-width":2,"stroke-linecap":`round`,"stroke-linejoin":`round`},Q=([e,t,n])=>{let r=document.createElementNS(`http://www.w3.org/2000/svg`,e);return Object.keys(t).forEach(e=>{r.setAttribute(e,String(t[e]))}),n?.length&&n.forEach(e=>{let t=Q(e);r.appendChild(t)}),r},Qe=(e,t={})=>Q([`svg`,{...Ze,...t},e]),$e=[[`rect`,{width:`14`,height:`14`,x:`8`,y:`8`,rx:`2`,ry:`2`}],[`path`,{d:`M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2`}]],et=[[`path`,{d:`M2 5h20`}],[`path`,{d:`M6 12h12`}],[`path`,{d:`M9 19h6`}]],tt=[[`path`,{d:`M5 12h14`}],[`path`,{d:`M12 5v14`}]],nt=[[`path`,{d:`M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8`}],[`path`,{d:`M21 3v5h-5`}],[`path`,{d:`M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16`}],[`path`,{d:`M8 16H3v5`}]],rt=[[`path`,{d:`M10 5H3`}],[`path`,{d:`M12 19H3`}],[`path`,{d:`M14 3v4`}],[`path`,{d:`M16 17v4`}],[`path`,{d:`M21 12h-9`}],[`path`,{d:`M21 19h-5`}],[`path`,{d:`M21 5h-7`}],[`path`,{d:`M8 10v4`}],[`path`,{d:`M8 12H3`}]],it=[[`path`,{d:`M18 6 6 18`}],[`path`,{d:`m6 6 12 12`}]],at=`/* Canonical tokens; no React/domain dependency or global reset. */
.hui-root {
  color-scheme: light;
  --hui-canvas: #f5f5f8;
  --hui-surface: #ffffff;
  --hui-raised: #ffffff;
  --hui-text: #262633;
  --hui-muted: #626273;
  --hui-border: #dcdce5;
  --hui-input-border: #8a8a9b;
  --hui-hover: #f0eff6;
  --hui-accent: #5844bd;
  --hui-accent-hover: #48369f;
  --hui-on-accent: #ffffff;
  --hui-selected: #efebff;
  --hui-focus: #6d50ce;
  --hui-success: #256144;
  --hui-success-surface: #ebf6ef;
  --hui-warning: #7c510b;
  --hui-warning-surface: #fff6df;
  --hui-danger: #a12d43;
  --hui-danger-surface: #fff0f2;
  --hui-font: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  --hui-mono: "SFMono-Regular", Consolas, monospace;
  --hui-radius: 6px;
  --hui-control-height: 36px;
  --hui-space: 12px;
  --hui-panel-space: 20px;
  --hui-shadow: 0 14px 48px #14142626;
  --hui-toolbar-padding: 4px;
  --hui-toolbar-gap: 4px;
  --hui-toolbar-border: 1px;
  --hui-toolbar-font-size: 13px;
}
.hui-root[data-hui-density="compact"] {
  --hui-control-height: 32px;
  --hui-space: 8px;
  --hui-panel-space: 12px;
}
.hui-root[data-hui-palette="sage"][data-hui-theme="light"] {
  --hui-canvas: #f6f8f2;
  --hui-surface: #ffffff;
  --hui-text: #304b39;
  --hui-muted: #67785f;
  --hui-border: #e1e8da;
  --hui-input-border: #a0af94;
  --hui-hover: #f0f5e9;
  --hui-accent: #54754c;
  --hui-accent-hover: #42613b;
  --hui-selected: #edf3e7;
  --hui-focus: #628253;
  --hui-radius: 10px;
  --hui-shadow: 0 10px 36px #29433124;
}
/* Workspace roles extend the canonical system; old Surface consumers keep their defaults. */
.hui-root {
  --hui-hairline: 1px;
  --hui-focus-width: 2px;
  --hui-focus-offset: 3px;
  --hui-space-tight: 4px;
  --hui-space-small: 8px;
  --hui-space-medium: 12px;
  --hui-space-large: 16px;
  --hui-space-section: 24px;
  --hui-font-caption: 11px;
  --hui-font-tooltip: var(--hui-font-caption);
  --hui-tooltip-line-height: 1.4;
  --hui-tooltip-weight: 400;
  --hui-tooltip-background: var(--hui-text);
  --hui-tooltip-foreground: var(--hui-surface);
  --hui-tooltip-max-width: 180px;
  --hui-tooltip-offset: 7px;
  --hui-tooltip-delay: 500ms;
  --hui-tooltip-long-press-delay: 480ms;
  --hui-tooltip-padding-block: var(--hui-space-tight);
  --hui-tooltip-padding-inline: var(--hui-space-small);
  --hui-tooltip-radius: var(--hui-radius);
  --hui-tooltip-shadow: 0 2px 8px #22233620;
  --hui-tooltip-layer: 2147483647;
  --hui-tooltip-arrow-width: 8px;
  --hui-tooltip-arrow-height: 4px;
  --hui-font-meta: 12px;
  --hui-font-control: 13px;
  --hui-font-body: 14px;
  --hui-font-heading: 24px;
  --hui-font-subject: 16px;
  --hui-weight-semibold: 600;
  --hui-line-reading: 1.7;
  --hui-icon-size: 16px;
  --hui-status-size: 6px;
  --hui-radius-pill: 999px;
  --hui-sidebar: var(--hui-canvas);
  --hui-workspace-radius: 10px;
  --hui-shell-sidebar-width: 216px;
  --hui-shell-header-height: 58px;
  --hui-shell-footer-height: 30px;
  --hui-shell-breakpoint: 980px;
  --hui-page-padding: 28px;
  --hui-queue-width: 290px;
  --hui-filter-gap: var(--hui-space-section);
  --hui-subject-heading-padding: var(--hui-space-large) var(--hui-space-section);
  --hui-evidence-width: 286px;
  --hui-evidence-breakpoint: 1000px;
  --hui-queue-breakpoint: 580px;
  --hui-queue-chip-width: 210px;
  --hui-search-min-width: 96px;
  --hui-composer-height: 64px;
  --hui-composer-max-height: 160px;
  --hui-subject-scroll-breakpoint: 500px;
  --hui-modal-width: 580px;
  --hui-dialog-inset: 16px;
  --hui-catalog-width: 290px;
  --hui-list-detail-breakpoint: 760px;
  --hui-panel-grid-min: 340px;
  --hui-reader-code-min-height: 180px;
}
.hui-root:where([data-hui-variant="workbench"]) {
  --hui-radius: 6px;
}
.hui-root[data-hui-variant="workbench"]:where(:not([data-hui-theme="dark"])) {
  --hui-canvas: #f7f8fb;
  --hui-sidebar: #f9fafc;
  --hui-text: #252a37;
  --hui-muted: #687080;
  --hui-border: #e8eaf0;
  --hui-hover: #f5f5fa;
  --hui-selected: #f1effd;
}
/* Semantic metrics: values live here; components consume roles rather than literal sizes. */
.hui-root {
  --hui-spinner-duration: 900ms;
  --hui-compact-control-height: 28px;
  --hui-space-micro: 2px;
  --hui-space-fine: 3px;
  --hui-space-dense: 6px;
  --hui-space-control: 10px;
  --hui-space-flow: 14px;
  --hui-space-relaxed: 18px;
  --hui-space-content: 20px;
  --hui-space-page: 28px;
  --hui-space-major: 32px;
  --hui-space-spacious: 36px;
  --hui-space-block: 40px;
  --hui-space-region: 48px;
  --hui-space-wide: 56px;
  --hui-space-composer: 64px;
  --hui-space-hero: 80px;
  --hui-space-display: 96px;
  --hui-line-body: 1.55;
  --hui-line-control: 1.4;
  --hui-line-input: 1.5;
  --hui-weight-control: 550;
  --hui-weight-normal: 400;
  --hui-disabled-opacity: .55;
  --hui-pending-opacity: .8;
  --hui-radius-small: 4px;
  --hui-button-padding-block: 6px;
  --hui-button-padding-inline: var(--hui-space-medium);
  --hui-button-gap: var(--hui-space-small);
  --hui-input-padding-block: 7px;
  --hui-input-padding-inline: var(--hui-space-control);
  --hui-textarea-min-height: 104px;
  --hui-field-gap: var(--hui-space-dense);
  --hui-badge-padding-block: var(--hui-space-micro);
  --hui-badge-padding-inline: 7px;
  --hui-notice-gap: var(--hui-space-dense);
  --hui-notice-padding: var(--hui-space-medium);
  --hui-empty-gap: var(--hui-space-control);
  --hui-empty-padding: var(--hui-space-section);
  --hui-skeleton-height: var(--hui-icon-size);
  --hui-disclosure-padding: var(--hui-space-control);
  --hui-tabs-padding: var(--hui-space-fine);
  --hui-dialog-width: 560px;
  --hui-dialog-backdrop: #15152680;
  --hui-font-dialog-title: 18px;
  --hui-font-object-title: 20px;
  --hui-object-heading-min-width: 180px;
  --hui-list-min-width: 240px;
  --hui-evidence-min-width: 220px;
  --hui-popover-padding: var(--hui-space-dense);
  --hui-menu-min-width: 112px;
  --hui-notice-max-width: 320px;
  --hui-preview-width: 320px;
  --hui-preview-padding: var(--hui-space-medium);
  --hui-preview-delay: 300ms;
  --hui-tree-indent: var(--hui-space-large);
  --hui-tree-row-height: var(--hui-control-height);
  --hui-stepper-input-width: 42px;
  --hui-resize-corner: 18px;
  --hui-floating-min-height: 160px;
  --hui-media-preview-height: 340px;
}
.hui-root:where([data-hui-variant="workbench"]) {
  --hui-mono: "SFMono-Regular", Consolas, "Liberation Mono", monospace;
  --hui-shadow: 0 16px 60px #252a3726;
  --hui-focus-offset: 2px;
  --hui-dialog-backdrop: #252a375c;
  --hui-font: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
  --hui-button-gap: var(--hui-space-dense);
  --hui-font-page-description: var(--hui-font-control);
  --hui-product-evidence-breakpoint: 1270px;
  --hui-product-heading-height: 108px;
}
.hui-root[data-hui-variant="studio"] {
  --hui-tree-indent: var(--hui-studio-tree-indent);
  --hui-tree-row-height: var(--hui-studio-control);
  --hui-stepper-input-width: var(--hui-studio-depth-input);
}

/* Accepted Workbench visual roles, shared by the public variant and actual product. */
.hui-root {
  --hui-font-card-title: 15px;
  --hui-font-overline: 10px;
  --hui-font-brand-caption: 9px;
  --hui-line-prose: 1.65;
  --hui-line-compact: 1.45;
  --hui-weight-emphasis: 650;
  --hui-transition-control: 160ms ease;
  --hui-layer-overlay: 20;
  --hui-layer-notice: 100;
  --hui-tracking-eyebrow: 0.11em;
  --hui-workbench-muted: #7c8291;
  --hui-workbench-subtle: #a3a8b3;
  --hui-workbench-divider: #f0f1f5;
  --hui-workbench-success: #368469;
  --hui-workbench-success-surface: #edf7f2;
  --hui-workbench-warning: #b27b24;
  --hui-workbench-warning-surface: #fff8e9;
  --hui-workbench-danger: #b95763;
  --hui-workbench-panel-shadow: 0 4px 20px #242b4007;
  --hui-workbench-focus-shadow: 0 0 0 3px #5844bd25;
  --hui-workbench-control-shadow: #252a3704;
  --hui-workbench-queue-selected: #f7f5ff;
  --hui-workbench-evidence-surface: #fdfdfe;
  --hui-workbench-navigation-text: #646b7a;
  --hui-workbench-body-text: #515866;
  --hui-workbench-discussion-text: #646b78;
  --hui-workbench-boundary-text: #917747;
  --hui-workbench-code-text: #56647e;
  --hui-workbench-editor-text: #596476;
  --hui-workbench-warning-border: #eee4cf;
  --hui-workbench-avatar-accent: #eeeafb;
  --hui-workbench-avatar-success: #e9f1eb;
  --hui-workbench-avatar-warm: #f5eee3;
  --hui-workbench-avatar-warm-text: #9a7a46;
  --hui-workbench-sidebar-shadow: 2px 0 20px #252a3710;
  --hui-panel-heading-min-height: 56px;
  --hui-status-icon-size: 12px;
  --hui-search-height: 32px;
  --hui-search-icon-size: 14px;
  --hui-fact-min-width: 80px;
  --hui-relation-icon-size: 28px;
  --hui-relation-chevron-size: 12px;
}

/* Studio roles: one source for React, DOM and ShadowRoot consumers. */
.hui-root {
  --hui-studio-control: 26px;
  --hui-studio-panel-header: 34px;
  --hui-studio-action-height: 38px;
  --hui-studio-launcher-size: 38px;
  --hui-studio-grip-height: 0px;
  --hui-studio-float-radius: var(--hui-workspace-radius);
  --hui-studio-float-height: 700px;
  --hui-studio-float-width: 380px;
  --hui-studio-min-width: 320px;
  --hui-studio-min-height: 300px;
  --hui-studio-icon: 14px;
  --hui-studio-font-xs: var(--hui-font-caption);
  --hui-studio-font-sm: var(--hui-font-meta);
  --hui-studio-font-control: var(--hui-font-meta);
  --hui-studio-font-body: var(--hui-font-body);
  --hui-studio-tiny: 2px;
  --hui-studio-xs: var(--hui-space-tight);
  --hui-studio-sm: var(--hui-space-small);
  --hui-studio-md: var(--hui-space-medium);
  --hui-studio-lg: var(--hui-space-large);
  --hui-studio-dense-pad: 10px;
  --hui-studio-dense-gap: 6px;
  --hui-studio-dense-tab: 28px;
  --hui-studio-radius: var(--hui-radius);
  --hui-studio-code-leading: 1.55;
  --hui-studio-float-shadow: var(--hui-shadow);
  --hui-studio-header: var(--hui-studio-panel-header);
  --hui-studio-chip: 24px;
  --hui-studio-pad: var(--hui-studio-dense-pad);
  --hui-studio-gap: var(--hui-studio-dense-gap);
  --hui-studio-input-pad-end: var(--hui-space-small);
  --hui-studio-font: var(--hui-font-meta);
  --hui-studio-meta: var(--hui-font-caption);
  --hui-studio-line: var(--hui-border);
  --hui-studio-ink: var(--hui-text);
  --hui-studio-muted: var(--hui-muted);
  --hui-studio-white: var(--hui-surface);
  --hui-studio-soft: var(--hui-canvas);
  --hui-studio-accent: var(--hui-accent);
  --hui-studio-selected: var(--hui-selected);
  --hui-studio-shadow: var(--hui-shadow);
  --hui-studio-hairline: var(--hui-hairline);
  --hui-studio-layer: 2147483646;
  --hui-studio-width: 374px;
  --hui-studio-inset: 16px;
  --hui-studio-height: 340px;
  --hui-studio-popup: 240px;
  --hui-studio-chip-max: 180px;
  --hui-studio-overlay-layer: 5;
  --hui-studio-popup-layer: 2;
  --hui-studio-dialog: 560px;
  --hui-studio-focus: var(--hui-focus-width);
  --hui-studio-leading: 1.55;
  --hui-studio-send-icon: 18px;
  --hui-studio-detail-image: 320px;
  --hui-studio-float-offset: 12px;
  --hui-studio-viewport-inset: 16px;
  --hui-studio-viewport-block-inset: 76px;
  --hui-studio-embedded-block-inset: 64px;
  --hui-studio-fact-label: 40px;
  --hui-studio-tree-indent: 16px;
  --hui-studio-depth-input: 30px;
  --hui-studio-depth-button: 22px;
  --hui-studio-navigation-width: 270px;
  --hui-studio-navigation-height: 430px;
  --hui-studio-capture-width: 480px;
  --hui-studio-capture-height: 340px;
  --hui-studio-source-width: 270px;
  --hui-studio-empty-height: 90px;
  --hui-studio-error-height: 60px;
  --hui-studio-coarse-control: 32px;
  --hui-studio-coarse-header: 38px;
  --hui-studio-coarse-action: 40px;
  --hui-studio-split-height: 6px;
  --hui-studio-split-handle: 32px;
  --hui-studio-value-string: var(--hui-success);
  --hui-studio-value-number: var(--hui-warning);
  --hui-studio-material-image-surface: var(--hui-success-surface);
  --hui-studio-material-image-border: var(--hui-border);
  --hui-studio-material-file-ink: var(--hui-muted);
  --hui-studio-preview-surface: var(--hui-selected);
  --hui-studio-preview-border: var(--hui-accent);
  --hui-studio-weight: 650;
  --hui-studio-source-line: 1.5;
  --hui-studio-tag-line: 1.6;
  --hui-studio-tag-pad-inline: 7px;
  --hui-studio-meta-small: 9px;
  --hui-studio-history-footer: 180px;
  --hui-studio-scope-width: 160px;
  --hui-studio-scope-min-width: 70px;
  --hui-studio-search-height: 20px;
  --hui-studio-unit-min-width: 54px;
  --hui-studio-unit-max-width: 90px;
  --hui-studio-swatch: 20px;
  --hui-studio-color-swatch: 24px;
  --hui-studio-glyph-width: 32px;
  --hui-studio-layout-control-width: 40px;
  --hui-studio-provenance-height: 140px;
}
.hui-root[data-hui-variant="studio"] {
  --hui-control-height: var(--hui-studio-control);
  --hui-icon-size: var(--hui-studio-icon);
  --hui-font-control: var(--hui-studio-font-control);
}
.hui-root:where([data-hui-variant="studio"]):not([data-hui-theme="dark"]) {
  --hui-text: #292b35;
  --hui-muted: #777b86;
  --hui-border: #e7e8ed;
  --hui-input-border: var(--hui-border);
  --hui-canvas: #f8f9fb;
  --hui-accent: #6552cb;
  --hui-accent-hover: #5140ad;
  --hui-selected: #f0edfc;
  --hui-hover: var(--hui-canvas);
  --hui-focus: #8271dc;
}
@media (pointer: coarse) {
  .hui-root[data-hui-variant="studio"] {
    --hui-studio-control: var(--hui-studio-coarse-control);
    --hui-studio-panel-header: var(--hui-studio-coarse-header);
    --hui-studio-action-height: var(--hui-studio-coarse-action);
  }
}
.hui-root[data-hui-theme="dark"] {
  color-scheme: dark;
  --hui-canvas: #1b1b23;
  --hui-surface: #24242e;
  --hui-raised: #2c2c38;
  --hui-text: #eeeef5;
  --hui-muted: #b5b5c6;
  --hui-border: #454553;
  --hui-input-border: #87879b;
  --hui-hover: #343440;
  --hui-accent: #b2a0ff;
  --hui-accent-hover: #c4b6ff;
  --hui-on-accent: #23183f;
  --hui-selected: #393052;
  --hui-focus: #c4b6ff;
  --hui-success: #8dd5ad;
  --hui-success-surface: #233b30;
  --hui-warning: #edc579;
  --hui-warning-surface: #3e3421;
  --hui-danger: #ffa6b3;
  --hui-danger-surface: #452932;
  --hui-shadow: 0 14px 48px #00000066;
}
/* Equal specificity keeps system-dark and explicit dark coherent for the opt-in variant. */
.hui-root[data-hui-variant="workbench"][data-hui-theme="dark"] {
  --hui-canvas: #1b1b23;
  --hui-sidebar: var(--hui-canvas);
  --hui-text: #eeeef5;
  --hui-muted: #b5b5c6;
  --hui-border: #454553;
  --hui-hover: #343440;
  --hui-selected: #393052;
}

.hui-root[data-hui-theme="dark"] {
  --hui-workbench-muted: var(--hui-muted);
  --hui-workbench-subtle: var(--hui-muted);
  --hui-workbench-divider: var(--hui-border);
  --hui-workbench-success: var(--hui-success);
  --hui-workbench-success-surface: var(--hui-success-surface);
  --hui-workbench-warning: var(--hui-warning);
  --hui-workbench-warning-surface: var(--hui-warning-surface);
  --hui-workbench-danger: var(--hui-danger);
  --hui-workbench-queue-selected: var(--hui-selected);
  --hui-workbench-evidence-surface: var(--hui-surface);
  --hui-workbench-navigation-text: var(--hui-muted);
  --hui-workbench-body-text: var(--hui-text);
  --hui-workbench-discussion-text: var(--hui-muted);
  --hui-workbench-boundary-text: var(--hui-warning);
  --hui-workbench-code-text: var(--hui-text);
  --hui-workbench-editor-text: var(--hui-text);
  --hui-workbench-warning-border: var(--hui-warning);
  --hui-workbench-avatar-accent: var(--hui-selected);
  --hui-workbench-avatar-success: var(--hui-success-surface);
  --hui-workbench-avatar-warm: var(--hui-warning-surface);
  --hui-workbench-avatar-warm-text: var(--hui-warning);
}

@media (prefers-color-scheme: dark) {
.hui-root[data-hui-theme="system"] {
  color-scheme: dark;
  --hui-canvas: #1b1b23;
  --hui-surface: #24242e;
  --hui-raised: #2c2c38;
  --hui-text: #eeeef5;
  --hui-muted: #b5b5c6;
  --hui-border: #454553;
  --hui-input-border: #87879b;
  --hui-hover: #343440;
  --hui-accent: #b2a0ff;
  --hui-accent-hover: #c4b6ff;
  --hui-on-accent: #23183f;
  --hui-selected: #393052;
  --hui-focus: #c4b6ff;
  --hui-success: #8dd5ad;
  --hui-success-surface: #233b30;
  --hui-warning: #edc579;
  --hui-warning-surface: #3e3421;
  --hui-danger: #ffa6b3;
  --hui-danger-surface: #452932;
  --hui-shadow: 0 14px 48px #00000066;
}
/* Equal specificity keeps system-dark and explicit dark coherent for the opt-in variant. */
.hui-root[data-hui-variant="workbench"][data-hui-theme="system"] {
  --hui-canvas: #1b1b23;
  --hui-sidebar: var(--hui-canvas);
  --hui-text: #eeeef5;
  --hui-muted: #b5b5c6;
  --hui-border: #454553;
  --hui-hover: #343440;
  --hui-selected: #393052;
}

.hui-root[data-hui-theme="system"] {
  --hui-workbench-muted: var(--hui-muted);
  --hui-workbench-subtle: var(--hui-muted);
  --hui-workbench-divider: var(--hui-border);
  --hui-workbench-success: var(--hui-success);
  --hui-workbench-success-surface: var(--hui-success-surface);
  --hui-workbench-warning: var(--hui-warning);
  --hui-workbench-warning-surface: var(--hui-warning-surface);
  --hui-workbench-danger: var(--hui-danger);
  --hui-workbench-queue-selected: var(--hui-selected);
  --hui-workbench-evidence-surface: var(--hui-surface);
  --hui-workbench-navigation-text: var(--hui-muted);
  --hui-workbench-body-text: var(--hui-text);
  --hui-workbench-discussion-text: var(--hui-muted);
  --hui-workbench-boundary-text: var(--hui-warning);
  --hui-workbench-code-text: var(--hui-text);
  --hui-workbench-editor-text: var(--hui-text);
  --hui-workbench-warning-border: var(--hui-warning);
  --hui-workbench-avatar-accent: var(--hui-selected);
  --hui-workbench-avatar-success: var(--hui-success-surface);
  --hui-workbench-avatar-warm: var(--hui-warning-surface);
  --hui-workbench-avatar-warm-text: var(--hui-warning);
}

}

.hui-root { font: var(--hui-font-body)/var(--hui-line-body) var(--hui-font); color: var(--hui-text); background: var(--hui-surface); text-align: start; min-inline-size: 0; container: hui / inline-size; }
.hui-root, .hui-root *, .hui-root *::before, .hui-root *::after { box-sizing: border-box; }
.hui-root [hidden]:not([hidden="until-found"]) { display: none !important; }
.hui-root :is(button, input, textarea, select) { font: inherit; letter-spacing: normal; }
.hui-root :is(button, input, textarea, select, summary, a, [tabindex]):focus-visible { outline: var(--hui-focus-width) solid var(--hui-focus); outline-offset: var(--hui-focus-offset); }
.hui-root :is(.hui-button, .hui-tabs-trigger) { appearance: none; margin: 0; color: var(--hui-text); background: var(--hui-surface); border: var(--hui-hairline) solid var(--hui-border); border-radius: var(--hui-radius); min-block-size: var(--hui-control-height); padding: var(--hui-button-padding-block) var(--hui-button-padding-inline); cursor: pointer; text-decoration: none; }
.hui-root .hui-button { display: inline-flex; align-items: center; justify-content: center; gap: var(--hui-space-small); font-weight: var(--hui-weight-control); line-height: var(--hui-line-control); white-space: normal; }
.hui-root .hui-button:hover:not(:disabled):not([aria-disabled="true"]) { background: var(--hui-hover); }
.hui-root .hui-button[data-variant="primary"] { color: var(--hui-on-accent); background: var(--hui-accent); border-color: transparent; }
.hui-root .hui-button[data-variant="primary"]:hover:not(:disabled):not([aria-disabled="true"]) { background: var(--hui-accent-hover); }
.hui-root .hui-button[data-variant="quiet"] { background: transparent; border-color: transparent; }
.hui-root .hui-button[data-variant="danger"] { color: var(--hui-danger); background: var(--hui-danger-surface); border-color: var(--hui-danger); }
.hui-root .hui-button[aria-pressed="true"] { color: var(--hui-accent); background: var(--hui-selected); border-color: var(--hui-accent); }
.hui-root :is(.hui-button, .hui-input, .hui-tabs-trigger):disabled { opacity: var(--hui-disabled-opacity); cursor: not-allowed; }
.hui-root .hui-button[aria-disabled="true"] { cursor: not-allowed; }
.hui-root .hui-button[aria-busy="true"] { opacity: var(--hui-pending-opacity); cursor: progress; }
.hui-root .hui-icon-button { inline-size: var(--hui-control-height); padding: var(--hui-space-dense); flex: none; }
.hui-root .hui-icon-button > span { display: inline-flex; }
.hui-root .hui-tooltip { max-inline-size:min(var(--hui-tooltip-max-width),calc(100vw - var(--hui-tooltip-padding-inline) - var(--hui-tooltip-padding-inline))); padding:var(--hui-tooltip-padding-block) var(--hui-tooltip-padding-inline); border-radius:var(--hui-tooltip-radius); background:var(--hui-tooltip-background); color:var(--hui-tooltip-foreground); font-family:var(--hui-font); font-size:var(--hui-font-tooltip); font-weight:var(--hui-tooltip-weight); line-height:var(--hui-tooltip-line-height); letter-spacing:normal; text-align:start; white-space:normal; overflow-wrap:anywhere; box-shadow:var(--hui-tooltip-shadow); z-index:var(--hui-tooltip-layer); pointer-events:none; }
.hui-root .hui-tooltip-arrow { fill:var(--hui-tooltip-background); inline-size:var(--hui-tooltip-arrow-width); block-size:var(--hui-tooltip-arrow-height); }
.hui-root.hui-toolbar, .hui-root .hui-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: var(--hui-toolbar-gap); padding: var(--hui-toolbar-padding); background: var(--hui-surface); border: var(--hui-toolbar-border) solid var(--hui-border); border-radius: var(--hui-radius); box-shadow: var(--hui-shadow); font-size: var(--hui-toolbar-font-size); container-type: normal; }
.hui-root .hui-field { display: grid; gap: var(--hui-field-gap); min-inline-size: 0; }
.hui-root .hui-label { color: var(--hui-text); font-size: var(--hui-font-body); font-weight: var(--hui-weight-control); }
.hui-root .hui-input { display: block; inline-size: 100%; min-inline-size: 0; min-block-size: var(--hui-control-height); border: var(--hui-hairline) solid var(--hui-input-border); border-radius: var(--hui-radius); padding: var(--hui-input-padding-block) var(--hui-input-padding-inline); background: var(--hui-surface); color: var(--hui-text); line-height: var(--hui-line-input); }
.hui-root .hui-input::placeholder { color: var(--hui-muted); opacity: 1; }
.hui-root .hui-input[aria-invalid="true"] { border-color: var(--hui-danger); }
.hui-root .hui-textarea { min-block-size: var(--hui-textarea-min-height); resize: vertical; }
.hui-root .hui-select { appearance: auto; }
.hui-root :is(.hui-hint, .hui-field-error) { font-size: var(--hui-font-meta); line-height: var(--hui-line-input); overflow-wrap: anywhere; }
.hui-root :is(.hui-hint, .hui-muted) { color: var(--hui-muted); }
.hui-root .hui-field-error { color: var(--hui-danger); }
.hui-root .hui-badge { display: inline-flex; align-items: center; inline-size: fit-content; gap: var(--hui-space-tight); border-radius: var(--hui-radius-small); padding: var(--hui-badge-padding-block) var(--hui-badge-padding-inline); font-size: var(--hui-font-meta); font-weight: var(--hui-weight-control); color: var(--hui-muted); background: var(--hui-hover); overflow-wrap: anywhere; }
.hui-root :is(.hui-badge, .hui-notice)[data-tone="info"] { color: var(--hui-accent); background: var(--hui-selected); }
.hui-root :is(.hui-badge, .hui-notice)[data-tone="success"] { color: var(--hui-success); background: var(--hui-success-surface); }
.hui-root :is(.hui-badge, .hui-notice)[data-tone="warning"] { color: var(--hui-warning); background: var(--hui-warning-surface); }
.hui-root :is(.hui-badge, .hui-notice)[data-tone="danger"] { color: var(--hui-danger); background: var(--hui-danger-surface); }
.hui-root .hui-notice { display: grid; gap: var(--hui-field-gap); padding: var(--hui-notice-padding); border: var(--hui-hairline) solid currentColor; border-radius: var(--hui-radius); overflow-wrap: anywhere; }
.hui-root :is(.hui-notice-title, .hui-empty-title) { font-weight: var(--hui-weight-semibold); }
.hui-root .hui-empty { display: grid; justify-items: start; gap: var(--hui-empty-gap); padding: var(--hui-empty-padding); }
.hui-root .hui-skeleton { block-size: var(--hui-skeleton-height); border-radius: var(--hui-radius-small); background: var(--hui-hover); }
.hui-root .hui-disclosure { border-block: var(--hui-hairline) solid var(--hui-border); }
.hui-root .hui-disclosure > summary { cursor: pointer; padding: var(--hui-disclosure-padding) 0; min-block-size: var(--hui-control-height); font-weight: var(--hui-weight-control); }
.hui-root .hui-disclosure > div { padding-block-end: var(--hui-space-medium); overflow-wrap: anywhere; }
.hui-root .hui-disclosure[data-variant="plain"] { border: 0; }
.hui-root .hui-disclosure[data-variant="plain"] > summary { padding-block: var(--hui-space-tight); font-weight: var(--hui-weight-normal); }
.hui-root .hui-disclosure[data-variant="plain"] > div { padding-block-end: var(--hui-space-tight); }
.hui-root .hui-tabs-list { display: flex; gap: var(--hui-space-tight); border-block-end: var(--hui-hairline) solid var(--hui-border); overflow-x: auto; padding: var(--hui-tabs-padding); }
.hui-root .hui-tabs-trigger { flex: none; border: 0; border-radius: var(--hui-radius-small) var(--hui-radius-small) 0 0; background: transparent; }
.hui-root .hui-tabs-trigger[data-state="active"] { color: var(--hui-accent); background: var(--hui-selected); box-shadow: inset 0 calc(-1 * var(--hui-focus-width)) var(--hui-accent); }
.hui-root .hui-tabs-content { padding-block: var(--hui-space); }
.hui-root .hui-tabs-content[data-state="inactive"] { display: none; }
.hui-root .hui-dialog { color: var(--hui-text); background: var(--hui-raised); border: var(--hui-hairline) solid var(--hui-border); border-radius: var(--hui-workspace-radius); box-shadow: var(--hui-shadow); inline-size: min(var(--hui-dialog-width), calc(100vw - var(--hui-dialog-inset) * 2)); max-block-size: calc(100dvh - var(--hui-dialog-inset) * 2); padding: 0; margin: auto; overflow: auto; }
.hui-root .hui-dialog::backdrop { background: var(--hui-dialog-backdrop); }
.hui-root .hui-dialog-header { display: flex; align-items: start; justify-content: space-between; gap: var(--hui-space-large); padding: var(--hui-panel-space); border-block-end: var(--hui-hairline) solid var(--hui-border); }
.hui-root .hui-dialog-header > div { min-inline-size: 0; overflow-wrap: anywhere; }
.hui-root .hui-dialog-header > .hui-button { flex-shrink: 0; white-space: nowrap; }
.hui-root .hui-dialog-header h2 { margin: 0; font: var(--hui-weight-semibold) var(--hui-font-dialog-title)/var(--hui-line-control) var(--hui-font); }
.hui-root .hui-dialog-header p { margin: var(--hui-space-dense) 0 0; color: var(--hui-muted); }
.hui-root .hui-dialog-body { padding: var(--hui-panel-space); }
.hui-root .hui-dialog-footer { padding: var(--hui-space) var(--hui-panel-space); border-block-start: var(--hui-hairline) solid var(--hui-border); }
.hui-root .hui-object-header { display: flex; align-items: start; justify-content: space-between; flex-wrap: wrap; gap: var(--hui-space-medium); padding-block-end: var(--hui-space-large); }
.hui-root .hui-object-heading { min-inline-size: 0; flex: 1 1 var(--hui-object-heading-min-width); }
.hui-root .hui-object-title { display: flex; flex-wrap: wrap; align-items: center; gap: var(--hui-space-small); }
.hui-root .hui-object-title :is(h1,h2,h3) { font: var(--hui-weight-semibold) var(--hui-font-object-title)/var(--hui-line-control) var(--hui-font); margin: 0; overflow-wrap: anywhere; }
.hui-root .hui-eyebrow { color: var(--hui-muted); font-size: var(--hui-font-meta); margin-block-end: var(--hui-space-dense); }
.hui-root .hui-actions { display: flex; align-items: center; flex-wrap: wrap; gap: var(--hui-space-small); }
.hui-root .hui-collection-toolbar { display: flex; flex-wrap: wrap; align-items: end; gap: var(--hui-space); padding: var(--hui-space); border-block-end: var(--hui-hairline) solid var(--hui-border); }
.hui-root .hui-list-detail { display: grid; grid-template-columns: minmax(var(--hui-list-min-width), 32%) minmax(0, 1fr); min-inline-size: 0; }
.hui-root :is(.hui-list-pane, .hui-detail-pane) { min-inline-size: 0; }
.hui-root .hui-list-pane { border-inline-end: var(--hui-hairline) solid var(--hui-border); }
.hui-root .hui-detail-pane { padding: var(--hui-panel-space); }
.hui-root .hui-evidence-layout { display: grid; grid-template-columns: minmax(0, 1fr) minmax(var(--hui-evidence-min-width), 36%); gap: var(--hui-space-content); }
.hui-root .hui-evidence-layout > * { min-inline-size: 0; overflow-wrap: anywhere; }
.hui-root .hui-evidence-layout > aside { border-inline-start: var(--hui-hairline) solid var(--hui-border); padding-inline-start: var(--hui-space-large); }
@container hui (max-width: 760px) {
  .hui-root .hui-evidence-layout { grid-template-columns: minmax(0, 1fr); }
  .hui-root .hui-evidence-layout > aside { border-inline-start: 0; padding-inline-start: 0; border-block-start: var(--hui-hairline) solid var(--hui-border); padding-block-start: var(--hui-space-large); }
}
.hui-root .hui-panel-drag-handle { cursor: grab; touch-action: none; user-select: none; }
.hui-root .hui-panel-drag-handle[data-hui-dragging] { cursor: grabbing; }
.hui-root .hui-panel-drag-handle :is(button, input, textarea, select, a, summary, [role="button"], [contenteditable]) { cursor: auto; touch-action: auto; user-select: auto; }
.hui-root :is(.hui-popover, .hui-transient-notice) { position: fixed; inset: auto; margin: 0; color: var(--hui-text); background: var(--hui-raised); border: var(--hui-hairline) solid var(--hui-border); border-radius: var(--hui-radius); box-shadow: var(--hui-shadow); font: inherit; max-inline-size: var(--hui-anchor-width, calc(100vw - var(--hui-dialog-inset))); max-block-size: var(--hui-anchor-height, calc(100dvh - var(--hui-dialog-inset))); overflow: auto; }
.hui-root .hui-popover { padding: var(--hui-space-dense); }
.hui-root .hui-popover[role="menu"] { min-inline-size: min(var(--hui-menu-min-width), var(--hui-anchor-width, calc(100vw - var(--hui-dialog-inset)))); }
.hui-root .hui-popover[role="menu"]:popover-open { display: flex; flex-direction: column; gap: var(--hui-space-micro); }
.hui-root .hui-popover[role="menu"] > .hui-button { justify-content: flex-start; white-space: nowrap; }
.hui-root .hui-transient-notice { padding: var(--hui-space-dense) var(--hui-space-control); max-inline-size: min(var(--hui-notice-max-width), var(--hui-anchor-width, calc(100vw - var(--hui-dialog-inset)))); color: var(--hui-success); background: var(--hui-success-surface); font-size: var(--hui-font-meta); overflow-wrap: anywhere; pointer-events: none; }
@media (forced-colors: active) {
  .hui-root :is(.hui-button, .hui-badge, .hui-notice, .hui-tabs-trigger) { border: var(--hui-hairline) solid ButtonText; }
  .hui-root .hui-tabs-trigger[data-state="active"] { outline: var(--hui-focus-width) solid Highlight; }
}
@media (prefers-reduced-motion: reduce) {
  .hui-root *, .hui-root *::before, .hui-root *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
}

/* Canonical workspace patterns. Geometries/colors resolve only through the token owner. */
.hui-root .hui-workbench-shell { block-size: 100dvh; min-block-size: 0; display: grid; grid-template-columns: var(--hui-shell-sidebar-width) minmax(0, 1fr); grid-template-rows: var(--hui-shell-header-height) minmax(0, 1fr) auto; background: var(--hui-canvas); font-size: var(--hui-font-control); }
.hui-root .hui-shell-navigation { grid-column: 1; grid-row: 1 / -1; background: var(--hui-sidebar); border-inline-end: var(--hui-hairline) solid var(--hui-border); min-block-size: 0; }
.hui-root .hui-shell-header { grid-column: 2; display: flex; align-items: center; gap: var(--hui-space-small); padding-inline: var(--hui-page-padding); border-block-end: var(--hui-hairline) solid var(--hui-border); background: var(--hui-surface); min-inline-size: 0; }
.hui-root .hui-shell-header-content { min-inline-size: 0; flex: 1; overflow-wrap: anywhere; }
.hui-root .hui-shell-main { grid-column: 2; min-inline-size: 0; min-block-size: 0; overflow: hidden; }
.hui-root .hui-shell-footer { grid-column: 2; display: flex; align-items: center; min-block-size: var(--hui-shell-footer-height); padding-inline: var(--hui-page-padding); color: var(--hui-muted); font-size: var(--hui-font-caption); border-block-start: var(--hui-hairline) solid var(--hui-border); }
.hui-root .hui-dialog[data-mode="inline"] { position: static; margin: 0; padding: 0; inline-size: 100%; max-inline-size: none; max-block-size: none; block-size: 100%; border: 0; border-radius: 0; box-shadow: none; overflow: auto; }
.hui-root .hui-navigation-dialog[data-mode="inline"] { background: var(--hui-sidebar); }
.hui-root .hui-navigation-dialog .hui-dialog-header { padding: var(--hui-space-section) var(--hui-space-large); border: 0; }
.hui-root .hui-navigation-dialog .hui-dialog-body { padding: var(--hui-space-small); }
.hui-root .hui-navigation-dialog nav { display: grid; gap: var(--hui-space-tight); }
.hui-root .hui-navigation-item { display: flex; align-items: center; gap: var(--hui-space-small); padding: var(--hui-space-small) var(--hui-space-medium); min-block-size: var(--hui-control-height); color: var(--hui-muted); text-decoration: none; border-radius: var(--hui-radius); overflow-wrap: anywhere; }
.hui-root .hui-navigation-item:hover { background: var(--hui-hover); }
.hui-root .hui-navigation-item[aria-current="page"] { color: var(--hui-accent); background: var(--hui-selected); font-weight: var(--hui-weight-semibold); }
.hui-root .hui-control-icon { display: inline-flex; flex: none; }
.hui-root :is(.hui-control-icon, .hui-relation-icon) > svg { inline-size: var(--hui-icon-size); block-size: var(--hui-icon-size); }
.hui-root .hui-workbench-shell[data-compact="true"] { grid-template-columns: minmax(0, 1fr); }
.hui-root .hui-workbench-shell[data-compact="true"] > :is(.hui-shell-header, .hui-shell-main, .hui-shell-footer) { grid-column: 1; }
.hui-root .hui-workbench-shell[data-compact="true"] > .hui-shell-navigation { position: absolute; inline-size: 0; block-size: 0; border: 0; }
.hui-root .hui-task-page { block-size: 100%; min-block-size: 0; display: flex; flex-direction: column; padding: var(--hui-page-padding); gap: var(--hui-space-section); }
.hui-root .hui-task-heading { flex: none; }
.hui-root .hui-task-heading .hui-object-header { padding: 0; }
.hui-root .hui-task-heading .hui-object-title :is(h1,h2,h3) { font-size: var(--hui-font-heading); }
.hui-root .hui-task-content { flex: 1; min-block-size: 0; min-inline-size: 0; }
.hui-root .hui-workspace { block-size: 100%; min-block-size: 0; overflow: hidden; display: flex; flex-direction: column; border: var(--hui-hairline) solid var(--hui-border); border-radius: var(--hui-workspace-radius); background: var(--hui-surface); }
.hui-root .hui-workspace-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: var(--hui-space-small); padding: var(--hui-space-small) var(--hui-space-large); border-block-end: var(--hui-hairline) solid var(--hui-border); }
.hui-root .hui-workspace-toolbar-content { flex: 1; min-inline-size: 0; }
.hui-root .hui-workspace-columns { display: grid; grid-template-columns: var(--hui-queue-width) minmax(0, 1fr) var(--hui-evidence-width); flex: 1; min-block-size: 0; }
.hui-root .hui-workspace-queue { min-inline-size: 0; overflow: auto; border-inline-end: var(--hui-hairline) solid var(--hui-border); }
.hui-root .hui-workspace-detail { min-inline-size: 0; min-block-size: 0; overflow: auto; }
.hui-root .hui-workspace-evidence { min-inline-size: 0; min-block-size: 0; border-inline-start: var(--hui-hairline) solid var(--hui-border); }
.hui-root .hui-evidence-dialog { inline-size: min(var(--hui-modal-width), calc(100vw - var(--hui-dialog-inset) * 2)); }
.hui-root .hui-evidence-dialog .hui-dialog-header h2 { font-size: var(--hui-font-control); }
.hui-root .hui-evidence-dialog .hui-dialog-body { display: grid; gap: var(--hui-space-large); }
.hui-root .hui-workspace[data-evidence-compact="true"] .hui-workspace-columns,
.hui-root .hui-workspace[data-has-evidence="false"] .hui-workspace-columns { grid-template-columns: var(--hui-queue-width) minmax(0, 1fr); }
.hui-root .hui-workspace[data-evidence-compact="true"] .hui-workspace-evidence { border: 0; min-inline-size: 0; position: absolute; inline-size: 0; block-size: 0; }
.hui-root .hui-workspace[data-queue-compact="true"] .hui-workspace-columns { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
.hui-root .hui-workspace[data-queue-compact="true"] .hui-workspace-queue { display: flex; overflow-x: auto; border-inline-end: 0; border-block-end: var(--hui-hairline) solid var(--hui-border); }
.hui-root .hui-workspace[data-queue-compact="true"] .hui-queue-item { flex: 0 0 var(--hui-queue-chip-width); border-inline-end: var(--hui-hairline) solid var(--hui-border); }
.hui-root .hui-workspace[data-queue-compact="true"] .hui-queue-item-description { display: none; }
.hui-root .hui-workspace[data-queue-compact="true"] .hui-queue-item > strong { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.hui-root .hui-queue-item { display: flex; flex-direction: column; gap: var(--hui-space-small); inline-size: 100%; min-inline-size: 0; padding: var(--hui-space-large); text-align: start; font: inherit; color: var(--hui-text); background: var(--hui-surface); border: 0; border-block-end: var(--hui-hairline) solid var(--hui-border); cursor: pointer; overflow-wrap: anywhere; }
.hui-root .hui-queue-item > strong { font-weight: var(--hui-weight-semibold); }
.hui-root .hui-queue-item:hover { background: var(--hui-hover); }
.hui-root .hui-queue-item[aria-pressed="true"] { background: var(--hui-selected); box-shadow: inset var(--hui-focus-width) 0 var(--hui-accent); }
.hui-root .hui-queue-item:disabled { cursor: not-allowed; color: var(--hui-muted); }
.hui-root .hui-queue-item-meta { display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--hui-space-tight); color: var(--hui-muted); font-size: var(--hui-font-caption); }
.hui-root .hui-queue-item-description { font-size: var(--hui-font-meta); color: var(--hui-muted); }
.hui-root .hui-subject-layout { block-size: 100%; min-block-size: 0; display: flex; flex-direction: column; }
.hui-root .hui-subject-header { flex: none; padding: var(--hui-space-large) var(--hui-space-section); border-block-end: var(--hui-hairline) solid var(--hui-border); }
.hui-root .hui-subject-header .hui-object-header { padding: 0; }
.hui-root .hui-subject-header .hui-object-title :is(h1,h2,h3) { font-size: var(--hui-font-subject); }
.hui-root .hui-subject-body { flex: 1; overflow: auto; min-block-size: 0; padding: var(--hui-space-large) var(--hui-space-section); line-height: var(--hui-line-reading); font-size: var(--hui-font-body); overflow-wrap: anywhere; }
.hui-root .hui-subject-body :is(p,pre,dl) { margin-block: 0 var(--hui-space-large); }
.hui-root .hui-subject-editor { flex: none; border-block-start: var(--hui-hairline) solid var(--hui-border); padding: var(--hui-space-medium) var(--hui-space-section); }
.hui-root .hui-reply-composer { display: grid; gap: var(--hui-space-small); }
.hui-root .hui-composer-label { font-size: var(--hui-font-meta); color: var(--hui-muted); }
.hui-root .hui-reply-composer .hui-textarea { min-block-size: var(--hui-composer-height); max-block-size: var(--hui-composer-max-height); resize: vertical; }
.hui-root .hui-composer-footer { display: flex; align-items: center; justify-content: space-between; gap: var(--hui-space-small); }
.hui-root .hui-composer-context { display: flex; align-items: center; gap: var(--hui-space-small); flex-wrap: wrap; color: var(--hui-muted); font-size: var(--hui-font-caption); min-inline-size: 0; overflow-wrap: anywhere; }
.hui-root .hui-composer-footer > .hui-button { flex: none; }
.hui-root .hui-panel { border: var(--hui-hairline) solid var(--hui-border); border-radius: var(--hui-workspace-radius); background: var(--hui-surface); min-inline-size: 0; }
.hui-root .hui-panel-heading { display: flex; align-items: center; flex-wrap: wrap; justify-content: space-between; gap: var(--hui-space-small); padding: var(--hui-space-medium) var(--hui-space-large); border-block-end: var(--hui-hairline) solid var(--hui-border); }
.hui-root .hui-panel-heading h2 { display: flex; flex-wrap: wrap; gap: var(--hui-space-small); margin: 0; font: inherit; font-weight: var(--hui-weight-semibold); }
.hui-root .hui-panel-heading h2 > span { font-weight: normal; color: var(--hui-muted); font-size: var(--hui-font-meta); }
.hui-root .hui-status-indicator { display: inline-flex; align-items: center; gap: var(--hui-space-tight); color: var(--hui-muted); font-size: var(--hui-font-meta); }
.hui-root .hui-status-indicator[data-tone="info"] { color: var(--hui-accent); }
.hui-root .hui-status-indicator[data-tone="success"] { color: var(--hui-success); }
.hui-root .hui-status-indicator[data-tone="warning"] { color: var(--hui-warning); }
.hui-root .hui-status-indicator[data-tone="danger"] { color: var(--hui-danger); }
.hui-root .hui-status-mark:empty { inline-size: var(--hui-status-size); block-size: var(--hui-status-size); background: currentColor; border-radius: var(--hui-radius-pill); }
.hui-root .hui-status-mark > svg { inline-size: var(--hui-icon-size); block-size: var(--hui-icon-size); display: block; }
.hui-root .hui-relation-link { display: flex; align-items: center; gap: var(--hui-space-small); inline-size: 100%; color: var(--hui-text); background: transparent; border: 0; border-radius: var(--hui-radius); padding: var(--hui-space-small); font: inherit; text-align: start; text-decoration: none; cursor: pointer; }
.hui-root .hui-relation-link:hover { background: var(--hui-hover); }
.hui-root .hui-relation-icon { display: inline-flex; flex: none; color: var(--hui-muted); }
.hui-root .hui-relation-content { flex: 1; min-inline-size: 0; display: grid; overflow-wrap: anywhere; }
.hui-root .hui-relation-content strong { font-weight: var(--hui-weight-semibold); }
.hui-root .hui-relation-content small { color: var(--hui-muted); font-size: var(--hui-font-meta); }
.hui-root .hui-search-field { display: flex; align-items: center; gap: var(--hui-space-small); min-inline-size: 0; color: var(--hui-muted); }
.hui-root .hui-fact { display: flex; align-items: baseline; gap: var(--hui-space-medium); padding-block: var(--hui-space-tight); font-size: var(--hui-font-meta); }
.hui-root .hui-fact dt { color: var(--hui-muted); flex: 0 0 var(--hui-composer-height); }
.hui-root .hui-fact dd { margin: 0; min-inline-size: 0; overflow-wrap: anywhere; }
.hui-root:where([data-hui-variant="workbench"]) :is(.hui-button,.hui-input) { font-size: var(--hui-font-control); }
.hui-root .hui-workbench-shell[data-compact="true"] { --hui-page-padding: var(--hui-space-medium); }
.hui-root .hui-workspace[data-queue-compact="true"] :is(.hui-subject-header,.hui-subject-body,.hui-subject-editor) { padding-inline: var(--hui-space-medium); }
.hui-root .hui-subject-header .hui-object-header { display: block; }
.hui-root .hui-subject-header .hui-actions { margin-block-start: var(--hui-space-medium); }
.hui-root:where([data-hui-variant="workbench"]) .hui-button svg { inline-size: var(--hui-icon-size); block-size: var(--hui-icon-size); }
.hui-root:where([data-hui-variant="workbench"]) .hui-notice[data-tone="neutral"] { color: var(--hui-muted); background: var(--hui-canvas); border-color: var(--hui-border); }
/* Narrow shells reserve space for the working subject, rather than repeating task help. */
.hui-root .hui-workbench-shell[data-compact="true"] .hui-task-page { gap: var(--hui-space-medium); }
.hui-root .hui-workbench-shell[data-compact="true"] .hui-task-heading :is(.hui-eyebrow,.hui-object-heading > .hui-muted) { display: none; }
.hui-root .hui-subject-reading { display: flex; flex-direction: column; flex: 1; min-block-size: 0; overflow: hidden; }
/* With little height, object header and body share ONE local scroll region; editor stays fixed. */
.hui-root .hui-subject-layout[data-short="true"] > .hui-subject-reading { display: block; overflow: auto; }
.hui-root .hui-subject-layout[data-short="true"] .hui-subject-body { overflow: visible; }
.hui-root .hui-search-field { min-inline-size: var(--hui-search-min-width); }
.hui-root .hui-workspace[data-queue-compact="true"] .hui-queue-item { gap: var(--hui-space-tight); padding: var(--hui-space-small) var(--hui-space-medium); }
/* The consumer supplies its brand/scope slot; wide navigation needs no duplicate visible heading. */
.hui-root .hui-navigation-dialog[data-mode="inline"] > .hui-dialog-header { display: none; }
.hui-root .hui-workbench-shell[data-fit="container"] { block-size: 100%; }
.hui-root .hui-navigation-group { display: grid; gap: var(--hui-space-tight); padding-block: var(--hui-space-small); }
.hui-root .hui-navigation-group-label { padding: var(--hui-space-small) var(--hui-space-medium); color: var(--hui-muted); font-size: var(--hui-font-caption); }

/* Catalogue/reader extension: explicit padding and a container-owned disclosure boundary. */
.hui-root .hui-list-detail[data-compact="true"] { display: block; }
.hui-root .hui-list-detail[data-compact="true"] > .hui-list-pane { border-inline-end: 0; }
.hui-root .hui-list-detail[data-compact="true"][data-active-pane="detail"] > .hui-list-pane,
.hui-root .hui-list-detail[data-compact="true"][data-active-pane="list"] > .hui-detail-pane { display: none; }
.hui-root .hui-list-detail[data-variant="panels"] { grid-template-columns: var(--hui-catalog-width) minmax(0, 1fr); gap: var(--hui-space-large); block-size: 100%; min-block-size: 0; }
.hui-root .hui-list-detail[data-variant="panels"] > :is(.hui-list-pane,.hui-detail-pane) { border: 0; padding: 0; block-size: 100%; min-block-size: 0; overflow: hidden; }
.hui-root .hui-panel[data-fit="container"] { display: flex; flex-direction: column; block-size: 100%; min-block-size: 0; overflow: hidden; }
.hui-root .hui-panel[data-fit="container"] > :not(.hui-panel-body,.hui-tabs,.hui-reader-surface) { flex-shrink: 0; }
.hui-root .hui-panel-body { padding: var(--hui-space-large); min-inline-size: 0; overflow-wrap: anywhere; }
.hui-root .hui-panel-body > :first-child { margin-block-start: 0; }
.hui-root .hui-panel-body > :last-child { margin-block-end: 0; }
.hui-root .hui-panel-body[data-scroll="true"] { flex: 1; min-block-size: 0; overflow: auto; overscroll-behavior: contain; }
.hui-root .hui-panel-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, var(--hui-panel-grid-min)), 1fr)); align-items: start; gap: var(--hui-space-large); }
.hui-root .hui-collection-row { display: flex; align-items: center; gap: var(--hui-space-medium); inline-size: 100%; padding: var(--hui-space-medium) var(--hui-space-large); border: 0; border-block-end: var(--hui-hairline) solid var(--hui-border); border-radius: 0; color: var(--hui-text); background: transparent; font: inherit; text-align: start; text-decoration: none; cursor: pointer; }
.hui-root .hui-collection-row:hover:not(:disabled) { background: var(--hui-hover); }
.hui-root .hui-collection-row[data-selected="true"] { background: var(--hui-selected); box-shadow: inset var(--hui-focus-width) 0 var(--hui-accent); }
.hui-root .hui-collection-row:disabled { opacity: var(--hui-disabled-opacity); cursor: not-allowed; }
.hui-root .hui-collection-row-content { display: grid; gap: var(--hui-space-tight); flex: 1; min-inline-size: 0; overflow-wrap: anywhere; }
.hui-root .hui-collection-row-content strong { font-weight: var(--hui-weight-semibold); }
.hui-root :is(.hui-collection-row-description,.hui-collection-row-content small,.hui-collection-row-trailing) { color: var(--hui-muted); font-size: var(--hui-font-meta); }
.hui-root :is(.hui-collection-row-leading,.hui-collection-row-trailing) { display: inline-flex; align-items: center; flex: none; gap: var(--hui-space-tight); }
.hui-root .hui-collection-row-leading { color: var(--hui-accent); }
.hui-root .hui-collection-row-leading svg { inline-size: var(--hui-icon-size); block-size: var(--hui-icon-size); }
.hui-root .hui-tabs[data-fit="container"] { display: flex; flex-direction: column; flex: 1; min-block-size: 0; min-inline-size: 0; overflow: hidden; }
.hui-root .hui-tabs[data-fit="container"] > .hui-tabs-list { flex-shrink: 0; }
.hui-root .hui-tabs[data-fit="container"] > .hui-tabs-content { flex: 1; min-block-size: 0; overflow: auto; padding: 0; }
.hui-root .hui-tabs-trigger { display: inline-flex; align-items: center; gap: var(--hui-space-small); }
.hui-root .hui-tabs-trigger svg { inline-size: var(--hui-icon-size); block-size: var(--hui-icon-size); }
.hui-root .hui-reader-surface { display: flex; flex-direction: column; flex: 1; block-size: 100%; min-block-size: 0; min-inline-size: 0; overflow: hidden; }
.hui-root :is(.hui-reader-toolbar,.hui-reader-footer) { flex: none; padding: var(--hui-space-medium) var(--hui-space-large); }
.hui-root .hui-reader-toolbar { border-block-end: var(--hui-hairline) solid var(--hui-border); }
.hui-root .hui-reader-toolbar > .hui-tabs-list { padding: 0; border: 0; }
.hui-root .hui-reader-body { flex: 1; min-block-size: 0; padding: var(--hui-space-large); overflow: auto; overscroll-behavior: contain; }
.hui-root .hui-reader-footer { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: var(--hui-space-small); color: var(--hui-muted); font-size: var(--hui-font-meta); border-block-start: var(--hui-hairline) solid var(--hui-border); }
.hui-root .hui-code-block { min-inline-size: 0; border: var(--hui-hairline) solid var(--hui-border); border-radius: var(--hui-radius); overflow: hidden; }
.hui-root .hui-code-block > header { display: flex; align-items: center; flex-wrap: wrap; gap: var(--hui-space-small); padding: var(--hui-space-small) var(--hui-space-medium); background: var(--hui-canvas); border-block-end: var(--hui-hairline) solid var(--hui-border); font-size: var(--hui-font-meta); }
.hui-root .hui-code-block > header > .hui-actions { margin-inline-start: auto; }
.hui-root .hui-code-block pre { margin: 0; padding: var(--hui-space-large); min-block-size: var(--hui-reader-code-min-height); overflow: auto; font: var(--hui-font-meta)/var(--hui-line-reading) var(--hui-mono); white-space: pre; color: var(--hui-text); background: var(--hui-surface); }
.hui-root .hui-media-frame { margin: 0; border: var(--hui-hairline) solid var(--hui-border); border-radius: var(--hui-radius); overflow: hidden; }
.hui-root .hui-media-content { display: grid; place-items: center; padding: var(--hui-space-medium); background: var(--hui-canvas); min-inline-size: 0; overflow: auto; }
.hui-root .hui-media-content > :is(img,video,canvas,svg) { display: block; max-inline-size: 100%; block-size: auto; }
.hui-root .hui-media-frame figcaption { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--hui-space-small); padding: var(--hui-space-medium); color: var(--hui-muted); font-size: var(--hui-font-meta); border-block-start: var(--hui-hairline) solid var(--hui-border); }

/* Named Panel identity composition; page and legacy default heading scales keep their owners. */
.hui-root .hui-object-header[data-variant="panel"] { padding: var(--hui-space-large); }
.hui-root .hui-object-header[data-variant="panel"] .hui-object-title :is(h1,h2,h3) { font-size: var(--hui-font-subject); }

/* Floating readers keep actions visible while only their body scrolls. */

.hui-root .hui-dialog[data-floating="true"][open] { display:flex; flex-direction:column; overflow:hidden; min-block-size:min(var(--hui-floating-min-height), 100dvh); }
.hui-root .hui-dialog[data-floating="true"] > .hui-dialog-header { cursor:grab; touch-action:none; user-select:none; flex:none; }
.hui-root .hui-dialog[data-floating="true"] > .hui-dialog-body { min-block-size:0; overflow:auto; flex:1; }
.hui-root .hui-dialog[data-floating="true"] > .hui-dialog-footer { flex:none; }
.hui-root .hui-panel-resize { position:absolute; right:0; bottom:0; width:var(--hui-resize-corner); height:var(--hui-resize-corner); border:0; padding:0; border-radius:0; background:linear-gradient(135deg,transparent 50%,var(--hui-muted) 50%,var(--hui-muted) 57%,transparent 57%,transparent 67%,var(--hui-muted) 67%,var(--hui-muted) 74%,transparent 74%) center/65% 65% no-repeat; cursor:nwse-resize; touch-action:none; z-index:1; }
.hui-root .hui-panel-resize:focus-visible { outline:var(--hui-focus-width) solid var(--hui-focus); outline-offset:calc(-1 * var(--hui-focus-width)); }

.hui-root .hui-page-heading { display:flex; justify-content:space-between; align-items:center; gap:var(--hui-space-large); padding-block:var(--hui-space-section); }
.hui-root .hui-page-heading h1 { margin:0; font-size:var(--hui-font-heading); line-height:var(--hui-line-control); font-weight:var(--hui-weight-semibold); }
.hui-root .hui-page-heading p { margin:var(--hui-space-small) 0 0; color:var(--hui-muted); font-size:var(--hui-font-control); }
.hui-root .hui-heading-actions { display:flex; flex-wrap:wrap; align-items:center; gap:var(--hui-space-small); }
.hui-root .hui-responsive-disclosure { min-inline-size:0; min-block-size:0; }
.hui-root .hui-responsive-disclosure[data-compact="true"] { display:contents; }
.hui-root .hui-responsive-disclosure[data-compact="false"] > .hui-dialog > .hui-dialog-header { display:none; }
.hui-root .hui-responsive-disclosure[data-compact="false"] > .hui-dialog > .hui-dialog-body { padding:0; block-size:100%; }
.hui-root .hui-search-trailing { flex:none; color:var(--hui-muted); }
.hui-root .hui-choice-group { display:flex; gap:var(--hui-space-tight); overflow:auto; padding:var(--hui-space-tight); border-radius:var(--hui-radius); background:var(--hui-canvas); }
.hui-root .hui-choice-group > button { display:inline-flex; align-items:center; justify-content:center; gap:var(--hui-space-dense); flex:none; min-block-size:var(--hui-control-height); border:0; border-radius:var(--hui-radius-small); padding:var(--hui-space-tight) var(--hui-space-small); font:inherit; color:var(--hui-muted); background:transparent; cursor:pointer; }
.hui-root .hui-choice-group > button[aria-checked="true"] { color:var(--hui-accent); background:var(--hui-selected); }
.hui-root .hui-choice-group > button:disabled { opacity:var(--hui-disabled-opacity); cursor:not-allowed; }
.hui-root .hui-number-stepper { display:inline-flex; align-items:center; gap:var(--hui-space-micro); }
.hui-root .hui-number-stepper input { width:var(--hui-stepper-input-width); min-width:0; min-height:var(--hui-control-height); padding:var(--hui-space-micro); border:var(--hui-hairline) solid var(--hui-border); border-radius:var(--hui-radius-small); color:var(--hui-text); background:var(--hui-surface); text-align:center; font:inherit; }
.hui-root .hui-tree-row { display:flex; justify-content:flex-start; width:100%; min-height:var(--hui-tree-row-height); padding:var(--hui-space-tight) var(--hui-space-small); padding-inline-start:calc(var(--hui-space-small) + var(--hui-tree-level) * var(--hui-tree-indent)); gap:var(--hui-space-dense); text-align:start; border:0; border-radius:var(--hui-radius-small); font-size:var(--hui-font-control); font-weight:var(--hui-weight-normal); }
.hui-root .hui-tree-label { min-width:0; flex:1; overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.hui-root :is(.hui-tree-icon,.hui-tree-trailing) { display:inline-flex; flex:none; gap:var(--hui-space-tight); align-items:center; }
.hui-root .hui-tree-row svg { width:var(--hui-icon-size); height:var(--hui-icon-size); }
.hui-root .hui-preview { display:grid; gap:var(--hui-space-tight); width:max-content; max-width:min(var(--hui-preview-width),calc(100vw - var(--hui-dialog-inset) * 2)); padding:var(--hui-preview-padding); color:var(--hui-text); background:var(--hui-raised); border:var(--hui-hairline) solid var(--hui-border); border-radius:var(--hui-radius); box-shadow:var(--hui-shadow); font:var(--hui-font-meta)/var(--hui-line-body) var(--hui-font); overflow-wrap:anywhere; z-index:var(--hui-tooltip-layer); }
.hui-root .hui-image-preview { display:block; max-width:100%; max-height:var(--hui-media-preview-height); width:auto; height:auto; margin:auto; object-fit:contain; }
.hui-root .hui-detail-trigger { display:inline-flex; align-items:center; gap:var(--hui-space-tight); max-width:100%; padding:var(--hui-space-tight); border:0; background:transparent; color:var(--hui-text); font:inherit; cursor:pointer; text-align:start; }

/* Accepted compact Workbench controls, composed by product Blocks. */
.hui-root:where([data-hui-variant="workbench"]) .hui-page-heading {
  min-height:var(--hui-product-heading-height);
  display:flex;
  align-items:center;
  justify-content:space-between;
  gap:var(--hui-space-large);
  padding:var(--hui-space-content) 0;
}
.hui-root:where([data-hui-variant="workbench"]) .hui-eyebrow {
  font-size:var(--hui-font-brand-caption);
  letter-spacing:var(--hui-tracking-eyebrow);
  font-weight:var(--hui-weight-semibold);
  color:var(--hui-workbench-subtle);
  margin-bottom:var(--hui-space-dense);
}
.hui-root:where([data-hui-variant="workbench"]) .hui-page-heading h1 {
  font-size:var(--hui-font-heading);
  line-height:inherit;
  font-weight:var(--hui-weight-emphasis);
  letter-spacing:-0.04em;
}
.hui-root:where([data-hui-variant="workbench"]) .hui-page-heading p {
  color:var(--hui-workbench-muted);
  font-size:var(--hui-font-meta);
  margin-top:var(--hui-space-dense);
}
.hui-root:where([data-hui-variant="workbench"]) .hui-heading-actions {
  display:flex;
  gap:var(--hui-space-small);
  flex-shrink:0;
}
.hui-root:where([data-hui-variant="workbench"]) .hui-panel {
  background:var(--hui-surface);
  border:var(--hui-hairline) solid var(--hui-border);
  border-radius:var(--hui-workspace-radius);
  overflow:hidden;
  box-shadow:var(--hui-workbench-panel-shadow);
  min-width:0;
}
.hui-root:where([data-hui-variant="workbench"]) .hui-panel-heading {
  display:flex;
  align-items:center;
  justify-content:space-between;
  padding:var(--hui-space-flow) var(--hui-space-relaxed);
  min-height:var(--hui-panel-heading-min-height);
  border-bottom:var(--hui-hairline) solid var(--hui-border);
  gap:var(--hui-space-small);
}
.hui-root:where([data-hui-variant="workbench"]) .hui-panel-heading h2 {
  font-size:var(--hui-font-control);
  font-weight:var(--hui-weight-semibold);
  min-width:0;
}
.hui-root:where([data-hui-variant="workbench"]) .hui-panel-heading h2 > span {
  font-size:var(--hui-font-caption);
  font-weight:var(--hui-weight-normal);
  color:var(--hui-workbench-muted);
  margin-left:var(--hui-space-control);
}
.hui-root:where([data-hui-variant="workbench"]) .hui-panel-heading .hui-button {
  font-size:var(--hui-font-caption);
}
.hui-root:where([data-hui-variant="workbench"]) .hui-status-indicator {
  display:inline-flex;
  align-items:center;
  gap:var(--hui-space-tight);
  font-size:var(--hui-font-caption);
  white-space:nowrap;
}
.hui-root:where([data-hui-variant="workbench"]) .hui-status-indicator svg {
  width:var(--hui-status-icon-size);
  height:var(--hui-status-icon-size);
}
.hui-root:where([data-hui-variant="workbench"]) .hui-search-field {
  display:flex;
  align-items:center;
  gap:var(--hui-space-small);
  border:var(--hui-hairline) solid var(--hui-border);
  border-radius:var(--hui-radius);
  padding:0 var(--hui-space-control);
  background:var(--hui-surface);
  height:var(--hui-search-height);
  color:var(--hui-workbench-muted);
  min-width:0;
}
.hui-root:where([data-hui-variant="workbench"]) .hui-search-field input {
  border:none;
  outline:none;
  min-width:0;
  width:100%;
  background:none;
  color:var(--hui-text);
  font-size:var(--hui-font-caption);
}
.hui-root:where([data-hui-variant="workbench"]) .hui-search-field input::placeholder {
  color:var(--hui-workbench-subtle);
}
.hui-root:where([data-hui-variant="workbench"]) .hui-search-field svg {
  width:var(--hui-search-icon-size);
}
.hui-root:where([data-hui-variant="workbench"]) .hui-search-field kbd {
  border:none;
  padding:0;
}
.hui-root:where([data-hui-variant="workbench"]) .hui-search-field:focus-within {
  border-color:var(--hui-accent);
  box-shadow:var(--hui-workbench-focus-shadow);
}
.hui-root:where([data-hui-variant="workbench"]) .hui-fact {
  display:flex;
  gap:var(--hui-space-medium);
  align-items:baseline;
  font-size:var(--hui-font-caption);
  padding:var(--hui-space-small) 0;
  min-width:0;
}
.hui-root:where([data-hui-variant="workbench"]) .hui-fact dt {
  color:var(--hui-workbench-muted);
  flex-shrink:0;
  min-width:var(--hui-fact-min-width);
}
.hui-root:where([data-hui-variant="workbench"]) .hui-fact dd {
  margin:0;
  min-width:0;
  overflow-wrap:anywhere;
}
.hui-root:where([data-hui-variant="workbench"]) .hui-fact code {
  line-height:var(--hui-line-prose);
}
.hui-root:where([data-hui-variant="workbench"]) .hui-relation-link {
  display:flex;
  align-items:center;
  gap:var(--hui-space-small);
  border:none;
  border-bottom:var(--hui-hairline) solid var(--hui-workbench-divider);
  background:none;
  padding:var(--hui-space-medium) 0;
  width:100%;
  text-align:left;
}
.hui-root:where([data-hui-variant="workbench"]) .hui-relation-icon {
  width:var(--hui-relation-icon-size);
  height:var(--hui-relation-icon-size);
  display:grid;
  place-items:center;
  background:var(--hui-canvas);
  border:var(--hui-hairline) solid var(--hui-border);
  border-radius:var(--hui-radius);
  color:var(--hui-workbench-muted);
  flex-shrink:0;
}
.hui-root:where([data-hui-variant="workbench"]) .hui-relation-link strong {
  display:block;
  font-size:var(--hui-font-caption);
  font-weight:var(--hui-weight-semibold);
}
.hui-root:where([data-hui-variant="workbench"]) .hui-relation-link small {
  display:block;
  color:var(--hui-workbench-muted);
  font-size:var(--hui-font-overline);
  margin-top:var(--hui-space-tight);
  line-height:var(--hui-line-prose);
}
.hui-root:where([data-hui-variant="workbench"]) .hui-relation-link > span:last-child {
  margin-left:auto;
  width:var(--hui-relation-chevron-size);
  color:var(--hui-workbench-subtle);
}
.hui-root .hui-field-group { container-type:inline-size; container-name:hui-fields; display:flex; flex-direction:column; gap:var(--hui-space-content); }
.hui-root .hui-field[data-orientation="horizontal"] { display:flex; align-items:baseline; }
@container hui-fields (min-width: 480px) {
  .hui-root .hui-field[data-orientation="responsive"] { display:flex; align-items:baseline; }
}
.hui-root .hui-field-set { min-width:0; border:0; margin:0; padding:0; display:grid; gap:var(--hui-space-large); }
.hui-root .hui-field-content { display:grid; flex:1; gap:var(--hui-space-micro); }
.hui-root .hui-separator { flex:none; height:var(--hui-hairline); width:100%; background:var(--hui-border); }
.hui-root .hui-separator[data-orientation="vertical"] { width:var(--hui-hairline); height:auto; align-self:stretch; }
.hui-root .hui-spinner { width:var(--hui-icon-size); height:var(--hui-icon-size); stroke-width:var(--hui-focus-width); animation:hui-spin var(--hui-spinner-duration) linear infinite; }
@keyframes hui-spin { to { transform:rotate(1turn); } }
.hui-root .hui-compat-button[data-compat-variant="row"] { justify-content:flex-start; width:100%; padding:var(--hui-space-medium) var(--hui-space-large); border:0; border-inline-start:var(--hui-focus-width) solid transparent; border-radius:0; text-align:start; }
.hui-root .hui-compat-button[data-compat-variant="row"][aria-current="true"] { border-inline-start-color:var(--hui-accent); background:var(--hui-selected); }
.hui-root .hui-compat-button[data-compat-variant="link"] { color:var(--hui-accent); text-decoration:underline; }
.hui-root .hui-compat-button:is([data-size="xs"],[data-size="icon-xs"]) { min-height:var(--hui-compact-control-height); font-size:var(--hui-font-caption); padding:var(--hui-space-tight) var(--hui-space-small); }
.hui-root .hui-compat-button:is([data-size="sm"],[data-size="icon-sm"]) { min-height:var(--hui-control-height); font-size:var(--hui-font-control); }
.hui-root .hui-compat-button[data-size^="icon"] { aspect-ratio:1; padding:var(--hui-space-tight); }

.hui-root:where([data-hui-variant="workbench"]) .hui-panel-heading { flex-wrap:nowrap; }
.hui-root:where([data-hui-variant="workbench"]) .hui-panel-heading h2 { display:block; }
.hui-root:where([data-hui-variant="workbench"]) .hui-search-field .hui-input { min-height:0; height:100%; padding:0; border-radius:0; }
.hui-root:where([data-hui-variant="workbench"]) .hui-fact dt { flex-basis:auto; }
.hui-root:where([data-hui-variant="workbench"]) .hui-status-indicator[data-tone="success"] { color:var(--hui-workbench-success); background:var(--hui-workbench-success-surface); }
.hui-root:where([data-hui-variant="workbench"]) .hui-status-indicator[data-tone="warning"] { color:var(--hui-workbench-warning); background:var(--hui-workbench-warning-surface); }
.hui-root:where([data-hui-variant="workbench"]) .hui-status-indicator[data-tone="info"] { color:var(--hui-accent); background:var(--hui-selected); }
.hui-root:where([data-hui-variant="workbench"]) .hui-status-mark { display:inline-flex; }
.hui-root .hui-media-reader { display:flex; flex-direction:column; min-width:0; min-height:0; gap:var(--hui-space-small); }
.hui-root :is(.hui-media-reader-toolbar,.hui-media-reader > footer) { flex:none; display:flex; flex-wrap:wrap; gap:var(--hui-space-small); align-items:center; }
.hui-root .hui-media-reader > footer { justify-content:flex-end; }
.hui-root .hui-media-reader-body { min-height:0; min-width:0; overflow:auto; }
.hui-root .hui-media-reader-body img { display:block; max-width:100%; max-height:var(--hui-media-preview-height); width:auto; height:auto; object-fit:contain; margin:auto; }

/* Compatibility variants retain their public visual meaning on the same badge primitive. */
.hui-root .hui-badge[data-compat-variant="default"] { color:var(--hui-on-accent); background:var(--hui-accent); }
.hui-root .hui-badge[data-compat-variant="outline"] { color:var(--hui-text); background:transparent; border-color:var(--hui-border); }
.hui-root .hui-badge:is([data-compat-variant="ghost"],[data-compat-variant="link"]) { background:transparent; }
.hui-root .hui-badge[data-compat-variant="link"] { color:var(--hui-accent); text-decoration:underline; }

/* Collection filters, rich queue rows and subject identity share semantic roles. */
.hui-root .hui-choice-group[data-variant="filters"] { display:flex; align-self:stretch; align-items:stretch; gap:var(--hui-filter-gap); padding:0; border:0; border-radius:0; background:transparent; min-inline-size:0; overflow-x:auto; }
.hui-root .hui-choice-group[data-variant="filters"] > button { display:inline-flex; align-items:center; flex:none; gap:var(--hui-space-tight); padding:var(--hui-space-small) 0; border:0; border-block-end:var(--hui-focus-width) solid transparent; border-radius:0; background:transparent; color:var(--hui-muted); font-size:var(--hui-font-control); white-space:nowrap; }
.hui-root .hui-choice-group[data-variant="filters"] > button[aria-checked="true"] { color:var(--hui-accent); border-block-end-color:var(--hui-accent); font-weight:var(--hui-weight-semibold); box-shadow:none; }
.hui-root .hui-choice-count { padding:var(--hui-space-micro) var(--hui-space-tight); border-radius:var(--hui-radius-small); background:var(--hui-canvas); font-size:var(--hui-font-caption); font-variant-numeric:tabular-nums; }
.hui-root [aria-checked="true"] > .hui-choice-count { background:var(--hui-selected); }
.hui-root .hui-object-identity { display:flex; align-items:center; justify-content:space-between; gap:var(--hui-space-small); }
.hui-root .hui-object-identity .hui-eyebrow { display:flex; align-items:center; flex-wrap:wrap; gap:var(--hui-space-small); margin:0; }
.hui-root .hui-object-metadata { display:flex; flex-wrap:wrap; align-items:center; gap:var(--hui-space-tight); color:var(--hui-muted); font-size:var(--hui-font-meta); }
.hui-root .hui-object-header[data-variant="subject"] { display:flex; flex-direction:column; align-items:stretch; gap:var(--hui-space-medium); padding:var(--hui-subject-heading-padding); border-block-end:var(--hui-hairline) solid var(--hui-border); }
.hui-root .hui-object-header[data-variant="subject"] .hui-object-heading { flex:auto; display:grid; gap:var(--hui-space-small); }
.hui-root .hui-object-header[data-variant="subject"] .hui-object-title :is(h1,h2,h3) { font-size:var(--hui-font-subject); line-height:var(--hui-line-reading); }
.hui-root .hui-queue-item-footer { display:flex; align-items:center; flex-wrap:wrap; gap:var(--hui-space-tight); color:var(--hui-muted); font-size:var(--hui-font-caption); }
@container hui (max-width:580px) {
.hui-root .hui-queue-item[data-responsive="true"] { flex:0 0 auto; max-inline-size:var(--hui-queue-chip-width); padding:var(--hui-space-tight) var(--hui-space-small); border:var(--hui-hairline) solid var(--hui-border); border-radius:var(--hui-radius-small); }
.hui-root .hui-queue-item[data-responsive="true"][aria-pressed="true"] { border-color:var(--hui-accent); box-shadow:none; }
.hui-root .hui-queue-item[data-responsive="true"] > :is(.hui-queue-item-meta,.hui-queue-item-description,.hui-queue-item-footer) { display:none; }
.hui-root .hui-queue-item[data-responsive="true"] > strong { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:var(--hui-font-meta); font-weight:var(--hui-weight-normal); }
  .hui-root .hui-queue-item[data-responsive="true"] > :is(.hui-queue-item-meta,.hui-queue-item-description,.hui-queue-item-footer) { display:none; }
  .hui-root .hui-choice-group[data-variant="filters"] { gap:var(--hui-space-medium); }
  .hui-root .hui-choice-group[data-variant="filters"] > button { font-size:var(--hui-font-meta); }
  .hui-root .hui-object-header[data-variant="subject"] { padding:var(--hui-space-medium); }
}

/* Tool layouts own containment; consumers own subjects, selection and effects. */
.hui-root :is(.hui-tool-panel,.hui-tool-column,.hui-tool-mount) {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-inline-size: 0;
  min-block-size: 0;
  max-inline-size: 100%;
}
.hui-root .hui-tool-panel { overflow: hidden; background: var(--hui-surface); }
.hui-root .hui-tool-panel > :not(.hui-tool-content) { flex-shrink: 0; }
.hui-root .hui-tool-mount { inline-size: 100%; }
.hui-root .hui-tool-content {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-inline-size: 0;
  min-block-size: 0;
  overflow: auto;
  overscroll-behavior: contain;
}
.hui-root .hui-tool-content[data-scroll="nested"] { overflow: hidden; }
.hui-root .hui-tool-reader { flex: 1; min-inline-size: 0; min-block-size: 0; overflow: auto; overscroll-behavior: contain; }
.hui-root .hui-tool-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  flex: none;
  min-inline-size: 0;
  min-block-size: var(--hui-studio-action-height);
  gap: var(--hui-studio-xs);
  padding-inline: var(--hui-studio-gap);
  border-block-start: var(--hui-hairline) solid var(--hui-border);
  background: var(--hui-surface);
}
.hui-root .hui-tool-actions > small { flex: 1; min-inline-size: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hui-root .hui-tool-tabs { display: flex; flex: none; min-inline-size: 0; max-inline-size: 100%; overflow-x: auto; scrollbar-width: thin; }
.hui-root .hui-tool-tabs > :is(button,[role="tab"]) { flex: none; }
.hui-root[data-hui-variant="studio"] .hui-icon-button {
  inline-size: var(--hui-studio-control);
  min-inline-size: var(--hui-studio-control);
  block-size: var(--hui-studio-control);
  min-block-size: var(--hui-studio-control);
  padding: 0;
}
.hui-root[data-hui-variant="studio"] .hui-icon-button svg { inline-size: var(--hui-studio-icon); block-size: var(--hui-studio-icon); }
.hui-root .hui-value-list { min-inline-size: 0; font: var(--hui-studio-font-sm)/var(--hui-studio-code-leading) var(--hui-mono); }
.hui-root .hui-value-list > div {
  display: grid;
  grid-template-columns: minmax(0,.8fr) minmax(0,1.8fr);
  min-inline-size: 0;
  gap: var(--hui-studio-sm);
  padding-block: var(--hui-studio-gap);
  border-block-end: var(--hui-hairline) solid var(--hui-border);
}
.hui-root .hui-value-list > div > code { min-inline-size: 0; font: inherit; color: var(--hui-muted); overflow-wrap: anywhere; }
.hui-root .hui-value-summary {
  display: block;
  min-inline-size: 0;
  max-inline-size: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: start;
  border: 0;
  background: none;
  padding: 0;
  color: var(--hui-text);
  font: inherit;
  cursor: pointer;
}
.hui-root .hui-value-summary[data-type="string"] { color: var(--hui-studio-value-string); }
.hui-root .hui-value-summary:is([data-type="number"],[data-type="boolean"]) { color: var(--hui-studio-value-number); }
.hui-root .hui-value-summary:hover { color: var(--hui-accent); }
.hui-root .hui-value-summary:focus-visible { outline: var(--hui-focus-width) solid var(--hui-focus); outline-offset: calc(-1 * var(--hui-focus-width)); }
.hui-root .hui-value-list[data-variant="compact"] > div { padding-block: var(--hui-studio-tiny); border: 0; align-items: baseline; }
.hui-root .hui-value-list[data-variant="compact"] .hui-value-summary { text-align: end; }
.hui-root .hui-value-list:empty::after { content: '—'; color: var(--hui-muted); }
`,ot=`--hui-studio-control: 26px;
  --hui-studio-panel-header: 34px;
  --hui-studio-action-height: 38px;
  --hui-studio-launcher-size: 38px;
  --hui-studio-grip-height: 0px;
  --hui-studio-float-radius: var(--hui-workspace-radius);
  --hui-studio-float-height: 700px;
  --hui-studio-float-width: 380px;
  --hui-studio-min-width: 320px;
  --hui-studio-min-height: 300px;
  --hui-studio-icon: 14px;
  --hui-studio-font-xs: var(--hui-font-caption);
  --hui-studio-font-sm: var(--hui-font-meta);
  --hui-studio-font-control: var(--hui-font-meta);
  --hui-studio-font-body: var(--hui-font-body);
  --hui-studio-tiny: 2px;
  --hui-studio-xs: var(--hui-space-tight);
  --hui-studio-sm: var(--hui-space-small);
  --hui-studio-md: var(--hui-space-medium);
  --hui-studio-lg: var(--hui-space-large);
  --hui-studio-dense-pad: 10px;
  --hui-studio-dense-gap: 6px;
  --hui-studio-dense-tab: 28px;
  --hui-studio-radius: var(--hui-radius);
  --hui-studio-code-leading: 1.55;
  --hui-studio-float-shadow: var(--hui-shadow);
  --hui-studio-header: var(--hui-studio-panel-header);
  --hui-studio-chip: 24px;
  --hui-studio-pad: var(--hui-studio-dense-pad);
  --hui-studio-gap: var(--hui-studio-dense-gap);
  --hui-studio-input-pad-end: var(--hui-space-small);
  --hui-studio-font: var(--hui-font-meta);
  --hui-studio-meta: var(--hui-font-caption);
  --hui-studio-line: var(--hui-border);
  --hui-studio-ink: var(--hui-text);
  --hui-studio-muted: var(--hui-muted);
  --hui-studio-white: var(--hui-surface);
  --hui-studio-soft: var(--hui-canvas);
  --hui-studio-accent: var(--hui-accent);
  --hui-studio-selected: var(--hui-selected);
  --hui-studio-shadow: var(--hui-shadow);
  --hui-studio-hairline: var(--hui-hairline);
  --hui-studio-layer: 2147483646;
  --hui-studio-width: 374px;
  --hui-studio-inset: 16px;
  --hui-studio-height: 340px;
  --hui-studio-popup: 240px;
  --hui-studio-chip-max: 180px;
  --hui-studio-overlay-layer: 5;
  --hui-studio-popup-layer: 2;
  --hui-studio-dialog: 560px;
  --hui-studio-focus: var(--hui-focus-width);
  --hui-studio-leading: 1.55;
  --hui-studio-send-icon: 18px;
  --hui-studio-detail-image: 320px;
  --hui-studio-float-offset: 12px;
  --hui-studio-viewport-inset: 16px;
  --hui-studio-viewport-block-inset: 76px;
  --hui-studio-embedded-block-inset: 64px;
  --hui-studio-fact-label: 40px;
  --hui-studio-tree-indent: 16px;
  --hui-studio-depth-input: 30px;
  --hui-studio-depth-button: 22px;
  --hui-studio-navigation-width: 270px;
  --hui-studio-navigation-height: 430px;
  --hui-studio-capture-width: 480px;
  --hui-studio-capture-height: 340px;
  --hui-studio-source-width: 270px;
  --hui-studio-empty-height: 90px;
  --hui-studio-error-height: 60px;
  --hui-studio-coarse-control: 32px;
  --hui-studio-coarse-header: 38px;
  --hui-studio-coarse-action: 40px;
  --hui-studio-split-height: 6px;
  --hui-studio-split-handle: 32px;
  --hui-studio-value-string: var(--hui-success);
  --hui-studio-value-number: var(--hui-warning);
  --hui-studio-material-image-surface: var(--hui-success-surface);
  --hui-studio-material-image-border: var(--hui-border);
  --hui-studio-material-file-ink: var(--hui-muted);
  --hui-studio-preview-surface: var(--hui-selected);
  --hui-studio-preview-border: var(--hui-accent);
  --hui-studio-weight: 650;
  --hui-studio-source-line: 1.5;
  --hui-studio-tag-line: 1.6;
  --hui-studio-tag-pad-inline: 7px;
  --hui-studio-meta-small: 9px;
  --hui-studio-history-footer: 180px;
  --hui-studio-scope-width: 160px;
  --hui-studio-scope-min-width: 70px;
  --hui-studio-search-height: 20px;
  --hui-studio-unit-min-width: 54px;
  --hui-studio-unit-max-width: 90px;
  --hui-studio-swatch: 20px;
  --hui-studio-color-swatch: 24px;
  --hui-studio-glyph-width: 32px;
  --hui-studio-layout-control-width: 40px;
  --hui-studio-provenance-height: 140px;`,$=new WeakMap;function st(e,t={}){let n=$.get(e);if(n&&n.nonce!==t.nonce)throw Error(`UI styles already installed with a different nonce`);if(!n){let r=e.nodeType===9?e:e.ownerDocument,i=r.createElement(`style`);i.dataset.huiStyles=``,t.nonce&&(i.nonce=t.nonce),i.textContent=at,(e.nodeType===9?r.head:e).appendChild(i),n={element:i,count:0,nonce:t.nonce},$.set(e,n)}let r=n;r.count++;let i=!1;return{release(){i||(i=!0,--r.count===0&&(r.element.remove(),$.delete(e)))}}}export{nt as a,$e as c,Ye as d,qe as f,Ve as h,rt as i,Qe as l,Z as m,ot as n,tt as o,Ke as p,it as r,et as s,st as t,Xe as u};
//# sourceMappingURL=install-BaaJrbmo.js.map