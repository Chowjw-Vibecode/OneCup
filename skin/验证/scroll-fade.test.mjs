import test from 'node:test';
import assert from 'node:assert/strict';
import {updateScrollFade,observeScrollFade} from '../scroll-fade.js';

function fakeElement({scrollHeight=500,clientHeight=300,scrollTop=0}={}){
 const classes=new Set(),listeners=new Map();
 return {
  scrollHeight,clientHeight,scrollTop,
  classList:{
   toggle(name,force){if(force)classes.add(name);else classes.delete(name);},
   remove(name){classes.delete(name);},
   contains(name){return classes.has(name);}
  },
  addEventListener(type,fn){listeners.set(type,fn);},
  removeEventListener(type,fn){if(listeners.get(type)===fn)listeners.delete(type);},
  trigger(type){listeners.get(type)?.();}
 };
}

test('scroll fade enables only when scrollable content remains below and clears at bottom',()=>{
 const el=fakeElement({scrollHeight:500,clientHeight:300,scrollTop:0});
 assert.equal(updateScrollFade(el),true);
 assert.equal(el.classList.contains('scroll-more-below'),true);

 el.scrollTop=196;
 assert.equal(updateScrollFade(el),false);
 assert.equal(el.classList.contains('scroll-more-below'),false);

 const short=fakeElement({scrollHeight:280,clientHeight:300,scrollTop:0});
 assert.equal(updateScrollFade(short),false);
 assert.equal(short.classList.contains('scroll-more-below'),false);
});

test('observeScrollFade updates on scroll and cleans up on dispose',()=>{
 const el=fakeElement({scrollHeight:600,clientHeight:300,scrollTop:0});
 const stop=observeScrollFade(el);
 assert.equal(el.classList.contains('scroll-more-below'),true);
 el.scrollTop=300;
 el.trigger('scroll');
 assert.equal(el.classList.contains('scroll-more-below'),false);
 el.scrollTop=100;
 el.trigger('scroll');
 assert.equal(el.classList.contains('scroll-more-below'),true);
 stop();
 assert.equal(el.classList.contains('scroll-more-below'),false);
});


test('disposing before the next animation frame keeps the fade removed',t=>{
 const original=globalThis.requestAnimationFrame;
 const queued=[];
 globalThis.requestAnimationFrame=callback=>queued.push(callback);
 t.after(()=>{
  if(original===undefined)delete globalThis.requestAnimationFrame;
  else globalThis.requestAnimationFrame=original;
 });
 const el=fakeElement({scrollHeight:600,clientHeight:300});
 const stop=observeScrollFade(el);
 stop();
 for(const callback of queued)callback();
 assert.equal(el.classList.contains('scroll-more-below'),false);
});
