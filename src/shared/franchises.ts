import type { FranchiseId, FranchiseInfo } from './types.ts';

export const FRANCHISES: FranchiseInfo[] = [
  {
    id: 'MI',
    name: 'Mumbai Indians',
    city: 'Mumbai',
    shortName: 'MI',
    primaryColor: '#004BA0',
    accentColor: '#D1AB3E',
    titles: 5,
    homeGround: 'Wankhede Stadium',
  },
  {
    id: 'CSK',
    name: 'Chennai Super Kings',
    city: 'Chennai',
    shortName: 'CSK',
    primaryColor: '#E5A812',
    accentColor: '#1C3C6E',
    titles: 5,
    homeGround: 'M. A. Chidambaram Stadium',
  },
  {
    id: 'RCB',
    name: 'Royal Challengers Bengaluru',
    city: 'Bengaluru',
    shortName: 'RCB',
    primaryColor: '#D41C24',
    accentColor: '#C5A059',
    titles: 0,
    homeGround: 'M. Chinnaswamy Stadium',
  },
  {
    id: 'KKR',
    name: 'Kolkata Knight Riders',
    city: 'Kolkata',
    shortName: 'KKR',
    primaryColor: '#4B2C78',
    accentColor: '#D4B450',
    titles: 3,
    homeGround: 'Eden Gardens',
  },
  {
    id: 'DC',
    name: 'Delhi Capitals',
    city: 'Delhi',
    shortName: 'DC',
    primaryColor: '#145DA0',
    accentColor: '#EF1B23',
    titles: 0,
    homeGround: 'Arun Jaitley Stadium',
  },
  {
    id: 'PBKS',
    name: 'Punjab Kings',
    city: 'Punjab',
    shortName: 'PBKS',
    primaryColor: '#C81D2B',
    accentColor: '#CBD5E1',
    titles: 0,
    homeGround: 'Maharaja Yadavindra Singh Stadium',
  },
  {
    id: 'RR',
    name: 'Rajasthan Royals',
    city: 'Rajasthan',
    shortName: 'RR',
    primaryColor: '#DB1A7B',
    accentColor: '#3B66C4',
    titles: 1,
    homeGround: 'Sawai Mansingh Stadium',
  },
  {
    id: 'SRH',
    name: 'Sunrisers Hyderabad',
    city: 'Hyderabad',
    shortName: 'SRH',
    primaryColor: '#F26522',
    accentColor: '#FACC15',
    titles: 1,
    homeGround: 'Rajiv Gandhi Intl. Stadium',
  },
  {
    id: 'GT',
    name: 'Gujarat Titans',
    city: 'Gujarat',
    shortName: 'GT',
    primaryColor: '#253356',
    accentColor: '#C9A23F',
    titles: 1,
    homeGround: 'Narendra Modi Stadium',
  },
  {
    id: 'LSG',
    name: 'Lucknow Super Giants',
    city: 'Lucknow',
    shortName: 'LSG',
    primaryColor: '#0066CC',
    accentColor: '#F58220',
    titles: 0,
    homeGround: 'BRSABV Ekana Stadium',
  },
];

export const FRANCHISE_MAP: Record<FranchiseId, FranchiseInfo> = FRANCHISES.reduce(
  (acc, f) => {
    acc[f.id] = f;
    return acc;
  },
  {} as Record<FranchiseId, FranchiseInfo>
);

export const FRANCHISE_IDS: FranchiseId[] = FRANCHISES.map((f) => f.id);
