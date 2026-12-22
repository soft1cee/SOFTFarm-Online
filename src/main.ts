import './style.css';

const startButton=document.querySelector<HTMLButtonElement>('#start-game')!;
startButton.addEventListener('click',async()=>{
  startButton.disabled=true;startButton.textContent='กำลังเตรียมฟาร์ม…';
  try{const {startGame}=await import('./startGame');startGame();document.querySelector('#start-screen')?.remove();}
  catch(error){startButton.disabled=false;startButton.textContent='ลองโหลดเกมอีกครั้ง';console.error('Unable to load SOFTFarm',error);}
});
