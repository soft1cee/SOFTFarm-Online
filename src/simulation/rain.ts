const hour=3600000, start=900000, duration=600000;
export const rainAge=(now:number)=>now%hour-start;
export const raining=(now:number)=>rainAge(now)>=0&&rainAge(now)<duration;

// Same continuous clock as farm_growth_clock. Each hour earns five bonus minutes.
export function growthClock(ms:number){
  return ms+(Math.floor(ms/hour)*duration+Math.min(duration,Math.max(0,rainAge(ms))))/2;
}

export function growthRemaining(watered:number,work:number,now:number){
  const target=growthClock(watered)+work;
  const cycles=Math.floor(target/(hour+duration/2));
  const offset=target-cycles*(hour+duration/2);
  const bonus=Math.min(duration/2,Math.max(0,(offset-start)/3));
  return Math.max(0,Math.ceil(cycles*hour+offset-bonus)-now);
}
