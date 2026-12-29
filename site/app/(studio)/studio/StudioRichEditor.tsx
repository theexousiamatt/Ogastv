'use client';

import { createPortal } from 'react-dom';
import React, { useEffect } from 'react';
import {
  $createParagraphNode, $getRoot, $getSelection, $isRangeSelection, FORMAT_TEXT_COMMAND,
  DecoratorNode, $getNodeByKey, $setSelection, type NodeKey, type RangeSelection, type LexicalEditor, type EditorState,
} from '@payloadcms/richtext-lexical/lexical';
import { LexicalComposer } from '@payloadcms/richtext-lexical/lexical/react/LexicalComposer';
import { RichTextPlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalRichTextPlugin';
import { ContentEditable } from '@payloadcms/richtext-lexical/lexical/react/LexicalContentEditable';
import { HistoryPlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalHistoryPlugin';
import { LexicalErrorBoundary } from '@payloadcms/richtext-lexical/lexical/react/LexicalErrorBoundary';
import { OnChangePlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalOnChangePlugin';
import { ListPlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalListPlugin';
import { LinkPlugin } from '@payloadcms/richtext-lexical/lexical/react/LexicalLinkPlugin';
import { useLexicalComposerContext } from '@payloadcms/richtext-lexical/lexical/react/LexicalComposerContext';
import { HeadingNode, QuoteNode, $createHeadingNode, $createQuoteNode } from '@payloadcms/richtext-lexical/lexical/rich-text';
import { ListNode, ListItemNode, INSERT_UNORDERED_LIST_COMMAND, INSERT_ORDERED_LIST_COMMAND } from '@payloadcms/richtext-lexical/lexical/list';
import { LinkNode, AutoLinkNode, TOGGLE_LINK_COMMAND } from '@payloadcms/richtext-lexical/lexical/link';
import { $setBlocksType } from '@payloadcms/richtext-lexical/lexical/selection';
import { Ellipsis, Pencil, ArrowUp, ArrowDown, Trash2, AlignLeft, AlignRight, AlignCenter, Maximize2, Columns2, ImagePlus, Bold, Italic, Underline, Heading2, Heading3, List, ListOrdered, Quote, Link as LinkIcon, Pilcrow, Undo2, Redo2 } from 'lucide-react';
import { UNDO_COMMAND, REDO_COMMAND } from '@payloadcms/richtext-lexical/lexical';

type Photo={id:string|number;url?:string;thumbnailURL?:string;alt?:string};
class StoryImage extends DecoratorNode<React.ReactElement>{
  __photo:Photo;
  __caption:string;
  __align='full';
  __side='';
  setLayout(align:unknown,side:unknown){
    this.__align=align==='left'||align==='right'||align==='center'?align:'full';
    this.__side=side==='first'||side==='second'?side:'';
    return this;
  }
  layoutClass(){
    return 'story-photo photo-'+this.__align+(this.__side?' pair-'+this.__side:'');
  }
  unpair(){
    const side=this.getLatest().__side;
    if(!side)return;
    const partner=side==='first'?this.getNextSibling():this.getPreviousSibling();
    if(partner instanceof StoryImage&&partner.__side===(side==='first'?'second':'first'))partner.getWritable().__side='';
    this.getWritable().__side='';
  }
  toggleSplit(){
    if(this.getLatest().__side){this.unpair();return;}
    const next=this.getNextSibling();
    if(!(next instanceof StoryImage)||next.__side){
      return;
    }
    this.getWritable().__side='first';
    next.getWritable().__side='second';
  }

  static getType(){return 'upload';}
  static clone(n:StoryImage){return new StoryImage(n.__photo,n.__caption,n.__key).setLayout(n.__align,n.__side);}
  constructor(photo:Photo={id:''},caption='',key?:NodeKey){
    super(key);this.__photo=photo;this.__caption=caption;
  }
  static importJSON(n:any){
    return new StoryImage(typeof n.value==='object'?n.value:{id:n.value},String(n.fields?.caption||'')).setLayout(n.fields?.align,n.fields?.side);
  }
  exportJSON(){
    return {type:'upload',version:3,format:'',relationTo:'media',value:this.__photo,
      fields:{ogasPhoto:true,caption:this.__caption,align:this.__align,side:this.__side}};
  }
  isInline(){return false;}
  createDOM(){const el=document.createElement('figure');el.className=this.layoutClass();return el;}
  updateDOM(prev:StoryImage,el:HTMLElement){if(prev.layoutClass()!==this.layoutClass())el.className=this.layoutClass();return false;}
  decorate(editor:LexicalEditor){
    return <PhotoFrame node={this} editor={editor}/>;
  }
}

const PhotoUpload=React.createContext<Props['onPhotos']>(undefined);
function PhotoFrame({node,editor}:{node:StoryImage;editor:LexicalEditor}){
  const upload=React.useContext(PhotoUpload);
  const [enabled,setEnabled]=React.useState(editor.isEditable());
  useEffect(()=>editor.registerEditableListener(setEnabled),[editor]);
  const [open,setOpen]=React.useState(false);
  const [editing,setEditing]=React.useState(false);
  const [status,setStatus]=React.useState<{text:string;percent?:number}|null>(null);
  const trigger=React.useRef<HTMLButtonElement>(null);
  const menu=React.useRef<HTMLDivElement>(null);
  const dialog=React.useRef<HTMLDialogElement>(null);
  const file=React.useRef<HTMLInputElement>(null);
  const title=React.useId();
  const photo=node.__photo;
  useEffect(()=>{
    if(!open)return;
    const panel=menu.current!;
    const position=()=>{
      const rect=trigger.current!.getBoundingClientRect();
      panel.style.left=Math.max(8,Math.min(rect.right-panel.offsetWidth,innerWidth-panel.offsetWidth-8))+'px';
      panel.style.top=Math.max(8,Math.min(rect.bottom+6,innerHeight-panel.offsetHeight-8))+'px';
    };
    const outside=(e:Event)=>{
      if(!panel.contains(e.target as Node)&&!trigger.current?.contains(e.target as Node))setOpen(false);
    };
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){setOpen(false);trigger.current?.focus();}};
    position();
    panel.focus({preventScroll:true});
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    document.addEventListener('keydown',escape);
    window.addEventListener('resize',position);
    window.addEventListener('scroll',position,true);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('focusin',outside);
      document.removeEventListener('keydown',escape);
      window.removeEventListener('resize',position);
      window.removeEventListener('scroll',position,true);
    };
  },[open]);
  const move=(up:boolean)=>editor.update(()=>{
    const other=up?node.getPreviousSibling():node.getNextSibling();
    if(!other)return;
    node.unpair();
    if(other instanceof StoryImage)other.unpair();
    if(up)other.insertBefore(node);else other.insertAfter(node);
  });
  const split=()=>{
    const ready=editor.getEditorState().read(()=>{
      const next=node.getNextSibling();
      return !!node.getLatest().__side||(next instanceof StoryImage&&!next.__side);
    });
    if(ready)editor.update(()=>node.toggleSplit());
    else dialog.current?.showModal();
  };
  async function addSecond(image:File){
    if(!upload||!editor.isEditable())return;
    setStatus({text:'Preparing photo…'});
    try{
      const [second]=await upload([image],(text,percent)=>setStatus({text,percent}));
      if(!second||!editor.getRootElement())return;
      editor.update(()=>{
        if(!node.isAttached())return;
        const first=node.getLatest();
        first.insertAfter(new StoryImage(second));
        first.toggleSplit();
      },{discrete:true,tag:'history-push'});
    }finally{setStatus(null);}
  }
  return <div contentEditable={false} className="ogas-photo-wrap">
    <div className="ogas-photo-frame">
      {photo.url||photo.thumbnailURL?<img src={photo.url||photo.thumbnailURL} alt={photo.alt||node.__caption}
        style={{width:'100%',maxHeight:480,objectFit:'contain',display:'block'}}/>:<span>Image preview unavailable</span>}
      <button type="button" className="ogas-photo-more" aria-label="Photo options" aria-expanded={open} ref={trigger}
        disabled={!enabled} onClick={()=>setOpen(!open)}><Ellipsis size={21}/></button>
    </div>
    {status&&<div role="status" className="ogas-inline-progress">{status.text}<progress max={100} value={status.percent}/></div>}
    {editing?<input autoFocus aria-label="Photo caption" className="ogas-field" placeholder="Add a caption" maxLength={500}
      value={node.__caption} onBlur={()=>setEditing(false)}
      onKeyDown={e=>{e.stopPropagation();if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();setEditing(false);trigger.current?.focus();}}}
      onChange={e=>{const value=e.target.value;editor.update(()=>{node.getWritable().__caption=value;});}}/>
      :node.__caption&&<div className="ogas-photo-caption">{node.__caption}</div>}
    {open&&createPortal(<div ref={menu} className="ogas-photo-menu" role="group" aria-label="Photo options" tabIndex={-1}
      onClick={e=>{if((e.target as Element).closest('button'))setOpen(false);}}>
      <div className="ogas-photo-desktop">
        <div className="ogas-photo-align">
          {([['left',AlignLeft],['center',AlignCenter],['right',AlignRight],['full',Maximize2]] as const).map(([align,Icon])=>{
            const label=align==='full'?'Full width':'Align '+align;
            return <button type="button" key={align} title={label} aria-label={label} aria-pressed={!node.__side&&node.__align===align}
              onClick={()=>editor.update(()=>{node.unpair();node.getWritable().__align=align;})}><Icon size={17}/></button>;
          })}
        </div>
        <button type="button" onClick={split}><Columns2 size={16}/>{node.__side?'Unpair photos':'Split view'}</button>
      </div>
      <button type="button" onClick={()=>setEditing(true)}><Pencil size={16}/>{node.__caption?'Edit caption':'Add caption'}</button>
      <button type="button" onClick={()=>move(true)}><ArrowUp size={16}/>Move up</button>
      <button type="button" onClick={()=>move(false)}><ArrowDown size={16}/>Move down</button>
      <button type="button" className="photo-remove" onClick={()=>editor.update(()=>{node.unpair();node.remove();})}><Trash2 size={16}/>Remove photo</button>
    </div>,document.body)}
    <dialog ref={dialog} aria-labelledby={title} className="ogas-split-dialog" onKeyDown={e=>e.stopPropagation()}>
      <Columns2 size={24}/>
      <h3 id={title}>Add a second photo</h3>
      <p>Upload a photo to place beside this one on desktop. On mobile, it will appear underneath.</p>
      <div>
        <button type="button" onClick={()=>dialog.current?.close()}>Cancel</button>
        <button type="button" disabled={!upload} onClick={()=>{dialog.current?.close();file.current?.click();}}>Upload second photo</button>
      </div>
    </dialog>
    <input hidden style={{display:'none'}} ref={file} type="file" accept="image/jpeg,image/png,image/webp,image/avif"
      onChange={e=>{const image=e.currentTarget.files?.[0];e.currentTarget.value='';if(image)void addSecond(image);}}/>
  </div>;
}

type BodyState = {root: {type?: string;children?: unknown[]}} & Record<string, unknown>;

const knownNodes=new Set(['root','paragraph','text','linebreak','tab','heading','quote','list','listitem','link','autolink']);
export function canEditRichBody(input:unknown):boolean {
  if(!input || typeof input!=='object') return true;
  const inspect=(node:unknown):boolean=>{
    if(!node || typeof node!=='object') return false;
    const x=node as {type?:unknown;children?:unknown[];fields?:unknown;root?:unknown};
    if(x.type==='upload')return (node as any).relationTo==='media'&&(node as any).fields?.ogasPhoto===true&&!!(node as any).value;
    if(x.root) return inspect(x.root);
    if(typeof x.type!=='string' || !knownNodes.has(x.type)) return false;
    // Payload links can carry custom fields. Preserve those documents until a
    // compatible link importer is available, rather than silently losing URLs.
    if((x.type==='link'||x.type==='autolink') && x.fields) return false;
    return !x.children || (Array.isArray(x.children)&&x.children.every(inspect));
  };
  return inspect(input);
}

type Props={
  value:BodyState|null;
  onChange:(body:BodyState,text:string)=>void;
  disabled?:boolean;
  onPhotos?:(files:File[],report:(message:string,percent?:number)=>void)=>Promise<Photo[]>;
};

// Keep transient upload UI out of article JSON and undo history.
function uploadPreview(editor:LexicalEditor,saved?:RangeSelection){
  const root=editor.getRootElement();
  if(!root)return;
  const preview=root.cloneNode(true) as HTMLElement;
  preview.contentEditable='false';
  preview.removeAttribute('data-lexical-editor');
  preview.removeAttribute('role');
  preview.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'));
  preview.querySelectorAll('button,input').forEach(el=>el.setAttribute('disabled',''));
  const box=document.createElement('span');
  box.className='ogas-inline-progress';
  box.setAttribute('role','status');
  const label=document.createElement('span');
  const bar=document.createElement('progress');
  bar.max=100;
  bar.setAttribute('aria-label','Uploading photos');
  box.append(label,bar);
  const anchor=saved&&editor.getElementByKey(saved.anchor.key);
  if(saved&&anchor&&root.contains(anchor)&&anchor!==root){
    const path:number[]=[];
    for(let el:Node=anchor;el!==root;el=el.parentNode!)
      path.unshift(Array.prototype.indexOf.call(el.parentNode!.childNodes,el));
    let target:Node=preview;
    for(const index of path)target=target.childNodes[index];
    let block=target;
    while(block.parentNode!==preview)block=block.parentNode!;
    if(/^(P|H[1-6])$/.test(block.nodeName)){
      const text=document.createTreeWalker(target,NodeFilter.SHOW_TEXT).nextNode();
      const at=saved.anchor.type==='text'&&text?text:target;
      const range=document.createRange();
      range.setStart(at,Math.min(saved.anchor.offset,at.nodeType===3?at.textContent?.length||0:at.childNodes.length));
      range.collapse(true);
      range.insertNode(box);
    }else preview.insertBefore(box,block.nextSibling);
  }else preview.append(box);
  const old=root.style.display;
  root.before(preview);
  root.style.display='none';
  const frame=requestAnimationFrame(()=>box.scrollIntoView({block:'nearest'}));
  return {
    report(message:string,percent?:number){
      label.textContent=message;
      if(percent===undefined)bar.removeAttribute('value');
      else bar.value=percent;
    },
    close(){cancelAnimationFrame(frame);preview.remove();root.style.display=old;}
  };
}

function Toolbar({onPhotos}:{onPhotos:Props['onPhotos']}){
  const [editor]=useLexicalComposerContext();
  const input=React.useRef<HTMLInputElement>(null);
  const last=React.useRef<RangeSelection|null>(null);
  useEffect(()=>editor.registerUpdateListener(({editorState})=>editorState.read(()=>{
    const sel=$getSelection();
    if($isRangeSelection(sel))last.current=sel.clone();
  })),[editor]);
  const pick=()=>{
    if(!onPhotos||!editor.isEditable())return;
    const saved=last.current?.clone();
    const picker=input.current!;
    picker.onchange=async()=>{
      const files=Array.from(picker.files||[]);
      picker.value='';
      if(!files.length)return;
      const progress=uploadPreview(editor,saved);
      if(!progress)return;
      let photos:Photo[];
      try{photos=await onPhotos(files,progress.report);}
      finally{progress.close();}
      if(!photos.length||!editor.getRootElement())return;
      editor.update(()=>{
        const nodes=photos.map(p=>new StoryImage(p));
        const after=$createParagraphNode();
        if(saved&&$getNodeByKey(saved.anchor.key)){
          saved.focus.set(saved.anchor.key,saved.anchor.offset,saved.anchor.type);
          $setSelection(saved);
          const block=saved.anchor.getNode().getTopLevelElement();
          if(block){
            let following=block.getNextSibling();
            if(block.getType()==='paragraph' || block.getType()==='heading'){
              const offset=saved.anchor.offset;
              const atStart=offset===0 && (saved.anchor.getNode()===block||saved.anchor.getNode()===block.getFirstChild());
              if(atStart)following=block;
              else if(offset<saved.anchor.getNode().getTextContentSize()||saved.anchor.getNode().getNextSibling()){
                saved.insertParagraph();
                following=block.getNextSibling();
              }
            }
            if(following){
              for(const node of nodes)following.insertBefore(node);
              following.selectStart();
              return;
            }
          }
          $getRoot().append(...nodes,after);
        }else{
          $getRoot().append(...nodes,after);
        }
        after.selectStart();
      },{discrete:true,tag:'history-push'});
    };
    picker.click();
  };
  const button=(label:string,Icon:React.ComponentType<{size?:number}>,run:()=>void)=>(
    <button type="button" key={label} title={label} aria-label={label}
      onMouseDown={e=>e.preventDefault()} onClick={run}><Icon size={17}/></button>
  );
  const blocks=(type:'paragraph'|'h2'|'h3'|'quote')=>{
    editor.update(()=>{
      const sel=$getSelection();
      if(!$isRangeSelection(sel)) return;
      $setBlocksType(sel,()=>{
        if(type==='paragraph') return $createParagraphNode();
        if(type==='quote') return $createQuoteNode();
        return $createHeadingNode(type);
      });
    });
  };
  const link=()=>{
    const address=window.prompt('Paste a website link (https://…)');
    if(address===null) return;
    if(!address.trim()) {editor.dispatchCommand(TOGGLE_LINK_COMMAND,null);return;}
    try{
      const url=new URL(address.trim());
      if(!['https:','http:'].includes(url.protocol)) throw new Error('URL protocol');
      editor.dispatchCommand(TOGGLE_LINK_COMMAND,url.toString());
    }catch{window.alert('Please use a valid http or https link.');}
  };
  return <div className="ogas-rich-toolbar" role="toolbar" aria-label="Article formatting">
    {button('Normal text',Pilcrow,()=>blocks('paragraph'))}
    {button('Heading',Heading2,()=>blocks('h2'))}
    {button('Small heading',Heading3,()=>blocks('h3'))}
    <span className="ogas-rich-divider"/>
    {button('Bold',Bold,()=>editor.dispatchCommand(FORMAT_TEXT_COMMAND,'bold'))}
    {button('Italic',Italic,()=>editor.dispatchCommand(FORMAT_TEXT_COMMAND,'italic'))}
    {button('Underline',Underline,()=>editor.dispatchCommand(FORMAT_TEXT_COMMAND,'underline'))}
    {button('Add link',LinkIcon,link)}
    {onPhotos&&button('Insert photos',ImagePlus,pick)}
    <input ref={input} type="file" hidden style={{display:'none'}} multiple accept="image/jpeg,image/png,image/webp,image/avif"/>
    <span className="ogas-rich-divider"/>
    {button('Bulleted list',List,()=>editor.dispatchCommand(INSERT_UNORDERED_LIST_COMMAND,undefined))}
    {button('Numbered list',ListOrdered,()=>editor.dispatchCommand(INSERT_ORDERED_LIST_COMMAND,undefined))}
    {button('Quote',Quote,()=>blocks('quote'))}
    <span className="ogas-rich-divider"/>
    {button('Undo',Undo2,()=>editor.dispatchCommand(UNDO_COMMAND,undefined))}
    {button('Redo',Redo2,()=>editor.dispatchCommand(REDO_COMMAND,undefined))}
  </div>;
}

function EditableState({disabled}: {disabled:boolean}){
  const [editor]=useLexicalComposerContext();
  useEffect(()=>editor.registerNodeTransform(StoryImage,node=>{
    if(!node.__side)return;
    const first=node.__side==='first';
    const peer=first?node.getNextSibling():node.getPreviousSibling();
    if(!(peer instanceof StoryImage)||peer.__side!==(first?'second':'first'))node.getWritable().__side='';
  }),[editor]);
  useEffect(()=>editor.setEditable(!disabled),[editor,disabled]);
  return null;
}

function Changes({onChange}:{onChange:Props['onChange']}){
  return <OnChangePlugin onChange={(state:EditorState)=>{
    state.read(()=>{
      const serialized=state.toJSON() as unknown as BodyState;
      const plain=$getRoot().getTextContent();
      onChange(serialized,plain);
    });
  }} ignoreSelectionChange/>;
}

export function StudioRichEditor({value,onChange,onPhotos,disabled=false}:Props){
  const init={
    namespace:'ogas-studio-rich',
    nodes:[StoryImage,HeadingNode,QuoteNode,ListNode,ListItemNode,LinkNode,AutoLinkNode],
    onError:(error:Error)=>{console.error('OgasTV article editor:',error);},
    editorState:value&&Array.isArray(value.root?.children)&&value.root.children.length
      ? JSON.stringify(value):undefined,
    theme:{
      paragraph:'ogas-rich-paragraph',
      heading:{h2:'ogas-rich-h2',h3:'ogas-rich-h3'},
      quote:'ogas-rich-quote',
      list:{ul:'ogas-rich-ul',ol:'ogas-rich-ol',listitem:'ogas-rich-listitem'},
      text:{bold:'ogas-rich-bold',italic:'ogas-rich-italic',underline:'ogas-rich-underline'},
      link:'ogas-rich-link',
    },
  };
  return <div className="ogas-rich-editor">
    <style>{`
.ogas-rich-editor .ogas-inline-progress{display:flex;flex-direction:column;gap:10px;box-sizing:border-box;width:100%;margin:16px 0;padding:16px;background:#f7f7f7;border:1px solid #e4e4e4;border-radius:10px;color:#222;font:500 14px/1.4 system-ui;text-align:left;letter-spacing:normal}
.ogas-inline-progress progress{display:block;width:100%;height:9px;accent-color:#b9372f}
.ogas-rich-editable:has(.ogas-inline-progress) .ogas-rich-placeholder{display:none}
.ogas-photo-wrap{font:14px/1.45 system-ui;min-width:0}
.ogas-photo-frame{position:relative;min-height:60px;background:#f5f5f5;border-radius:10px;overflow:hidden;box-shadow:0 0 0 1px #0001}
.ogas-photo-frame .ogas-photo-more{position:absolute;top:10px;right:10px;width:40px;height:40px;display:grid;place-items:center;padding:0;background:#fff;color:#171717;box-shadow:0 2px 9px #0002;border:1px solid #0001;border-radius:50%;cursor:pointer}
.ogas-photo-caption{color:#535353;font-size:13px;margin-top:6px;overflow-wrap:anywhere}
.ogas-photo-menu,.ogas-split-dialog{box-sizing:border-box;background:white;color:#191919;font:14px/1.4 system-ui;border:1px solid #0001;box-shadow:0 10px 36px #0002;border-radius:14px;text-align:left}
.ogas-photo-menu{position:fixed;z-index:2147483640;width:min(218px,95vw);max-height:calc(100dvh - 16px);overflow:auto;padding:6px;outline:none}
.ogas-photo-menu button,.ogas-split-dialog button{font:500 14px/1.4 system-ui;cursor:pointer;border:0;border-radius:8px;display:flex;align-items:center;gap:10px;padding:10px 12px;background:white;color:#222}
.ogas-photo-menu button{width:100%;min-height:42px}
.ogas-photo-menu button:hover,.ogas-split-dialog button:hover{background:#f3f3f3}
.ogas-photo-menu button[aria-pressed=true]{background:#202020;color:white}
.ogas-photo-align{display:flex;gap:3px;padding-bottom:6px;border-bottom:1px solid #eee;margin-bottom:4px}
.ogas-photo-align button{justify-content:center}
.ogas-photo-menu .photo-remove{color:#b32b20}
dialog.ogas-split-dialog{position:fixed;inset:0;margin:auto;padding:24px;width:min(410px,calc(100vw - 32px))}
.ogas-split-dialog:not([open]){display:none}
.ogas-split-dialog::backdrop{background:#10101080}
.ogas-split-dialog h3{font:650 21px/1.3 system-ui;margin:12px 0 6px}
.ogas-split-dialog p{font:14px/1.55 system-ui;color:#555;margin:0 0 22px}
.ogas-split-dialog>div{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
.ogas-split-dialog button:last-child{background:#b32b20;color:white}
@media(max-width:950px){.ogas-photo-desktop{display:none}}
@media(min-width:951px){
.ogas-rich-content figure.story-photo{box-sizing:border-box;display:block;width:100%;margin:20px 0}
.ogas-rich-content figure.photo-left,.ogas-rich-content figure.photo-right,.ogas-rich-content figure.photo-center{width:72%}
.ogas-rich-content figure.photo-right{margin-left:auto}
.ogas-rich-content figure.photo-center{margin-inline:auto}
.ogas-rich-content figure.pair-first:has(+ figure.pair-second),.ogas-rich-content figure.pair-first + figure.pair-second{display:inline-block;vertical-align:top;width:calc(50% - 10px);margin:20px 0}
.ogas-rich-content figure.pair-first + figure.pair-second{margin-left:20px}
.ogas-rich-content figure.pair-first:has(+ figure.pair-second) img,.ogas-rich-content figure.pair-first + figure.pair-second img{aspect-ratio:4/3;object-fit:contain}
}
@media(max-width:950px){.ogas-rich-content figure.story-photo{width:100%;display:block;margin:20px 0}}
`}</style>
    <PhotoUpload.Provider value={onPhotos}>
    <LexicalComposer initialConfig={init}>
      <Toolbar onPhotos={onPhotos}/>
      <div className="ogas-rich-editable">
        <RichTextPlugin
          contentEditable={<ContentEditable className="ogas-rich-content" aria-label="Article body" />}
          placeholder={<div className="ogas-rich-placeholder">Write your article here…</div>}
          ErrorBoundary={LexicalErrorBoundary}
        />
      </div>
      <HistoryPlugin/>
      <ListPlugin/>
      <LinkPlugin/>
      <EditableState disabled={disabled}/>
      <Changes onChange={onChange}/>
    </LexicalComposer>
    </PhotoUpload.Provider>
  </div>;
}
