import {API} from '../api';
import {fetchWithTimeout as fetch} from './http';
import type {Point} from './marketData';

type Region={name:string;slug:string};
export type PriceSeriesResult={regions:Region[];series:Record<string,Point[]>};

// Share pending requests only. A later visit must reflect newly saved prices.
const requests=new Map<string,Promise<PriceSeriesResult>>();
export function getPriceSeries(region:string):Promise<PriceSeriesResult>{
 const cached=requests.get(region);
 if(cached)return cached;
 const request=fetch(`${API}/api/public/price-series?region=${encodeURIComponent(region)}`,{cache:"no-store"})
  .then(async response=>{
   if(!response.ok)throw new Error('Price request failed');
   return response.json() as Promise<PriceSeriesResult>;
  }).finally(()=>{requests.delete(region)});
 requests.set(region,request);
 return request;
}
