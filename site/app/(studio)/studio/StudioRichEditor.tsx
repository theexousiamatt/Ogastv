'use client';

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
import { AlignLeft, AlignRight, AlignCenter, Maximize2, Columns2, ImagePlus, Bold, Italic, Underline, Heading2, Heading3, List, ListOrdered, Quote, Link as LinkIcon, Pilcrow, Undo2, Redo2 } from 'lucide-react';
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
      window.alert('Place a second unpaired photo directly below this one, then choose Split view.');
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
    const photo=this.__photo;
    const move=(up:boolean)=>editor.update(()=>{
      const other=up?this.getPreviousSibling():this.getNextSibling();
      this.unpair();
      if(other instanceof StoryImage)other.unpair();
      if(other)up?other.insertBefore(this):other.insertAfter(this);
    });
    return <div contentEditable={false} style={{fontSize:14,lineHeight:1.5}}>
      {photo.url||photo.thumbnailURL?<img src={photo.url||photo.thumbnailURL} alt={photo.alt||this.__caption}
        style={{width:'100%',maxHeight:480,objectFit:'contain',display:'block'}}/>:<span>Image preview unavailable</span>}
      <div className="photo-layout" role="group" aria-label="Desktop photo layout">
        {([['left',AlignLeft],['center',AlignCenter],['right',AlignRight],['full',Maximize2]] as const).map(([align,Icon])=>{
          const label=align==='full'?'Full width':'Align '+align;
          return <button type="button" key={align} title={label} aria-label={label}
            aria-pressed={!this.__side&&this.__align===align}
            onClick={()=>editor.update(()=>{this.unpair();this.getWritable().__align=align;})}><Icon size={17}/></button>;
        })}
        <button type="button" aria-pressed={!!this.__side} title={this.__side?'Separate photos':'Pair with the next photo'}
          onClick={()=>editor.update(()=>this.toggleSplit())}><Columns2 size={17}/>{this.__side?'Unpair':'Split view'}</button>
      </div>
      <input aria-label="Photo caption" className="ogas-field" placeholder="Add a caption (optional)" maxLength={500}
        value={this.__caption} onKeyDown={e=>e.stopPropagation()}
        onChange={e=>{const value=e.target.value;editor.update(()=>{this.getWritable().__caption=value;});}}/>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        <button type="button" className="ogas-button" onClick={()=>move(true)}>Move up</button>
        <button type="button" className="ogas-button" onClick={()=>move(false)}>Move down</button>
        <button type="button" className="ogas-button" onClick={()=>editor.update(()=>{this.unpair();this.remove();})}>Remove</button>
      </div>
    </div>;
  }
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
.ogas-rich-editor .photo-layout{display:none}
@media(min-width:951px){
.ogas-rich-editor .photo-layout{display:flex;flex-wrap:wrap;gap:4px;margin:10px 0}
.ogas-rich-editor .photo-layout button{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:0 9px;min-height:36px;background:white;border:1px solid #ddd;border-radius:6px;font:500 13px system-ui;color:#242424;cursor:pointer}
.ogas-rich-editor .photo-layout button[aria-pressed=true]{background:#242424;color:white;border-color:#242424}
}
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
  </div>;
}
