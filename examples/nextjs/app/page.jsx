'use client';
import {useState} from 'react';
import {DancingAI} from '@dancingai/inspection-page/react';
function Counter(props) {
  const [count,setCount]=useState(0);
  return <main {...props}><h1>Next.js DancingAI</h1><button onClick={()=>setCount(count+1)}>Count {count}</button></main>;
}
export default function Page() {return <><Counter/><DancingAI /></>;}
