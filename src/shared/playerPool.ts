import { FRANCHISE_IDS } from './franchises.ts';
import { MODE_CONFIG, roundCr } from './auctionRules.ts';
import type { AuctionMode, AuctionPlayer, FranchiseId, PlayerRole } from './types.ts';

interface RetainedSeed {
  name: string;
  country: string;
  role: PlayerRole;
  bat: string;
  bowl: string;
  age: number;
  caps: number;
  price: number;
  stats: string;
}

const RETAINED_BY_FRANCHISE: Record<FranchiseId, RetainedSeed[]> = {
  MI: [
    { name: 'Rohit Sharma', country: 'India', role: 'BAT', bat: 'RHB', bowl: 'Right-arm offbreak', age: 39, caps: 272, price: 16.3, stats: '6,920 IPL runs · SR 131.8' },
    { name: 'Suryakumar Yadav', country: 'India', role: 'BAT', bat: 'RHB', bowl: 'Right-arm medium', age: 36, caps: 166, price: 16.35, stats: '3,980 IPL runs · SR 147.2' },
    { name: 'Jasprit Bumrah', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast', age: 32, caps: 147, price: 18.0, stats: '184 IPL wkts · Econ 7.26' },
    { name: 'Hardik Pandya', country: 'India', role: 'AR', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 33, caps: 151, price: 16.35, stats: '2,690 runs · 72 wkts' },
    { name: 'Tilak Varma', country: 'India', role: 'BAT', bat: 'LHB', bowl: 'Right-arm offbreak', age: 24, caps: 52, price: 8.0, stats: '1,480 IPL runs · SR 146.5' },
    { name: 'Trent Boult', country: 'New Zealand', role: 'BOWL', bat: 'RHB', bowl: 'Left-arm fast-medium', age: 37, caps: 118, price: 12.5, stats: '139 IPL wkts · Econ 8.15' },
    { name: 'Ryan Rickelton', country: 'South Africa', role: 'WK', bat: 'LHB', bowl: 'Wicketkeeper', age: 30, caps: 15, price: 4.0, stats: '445 IPL runs · SR 151.0' },
    { name: 'Naman Dhir', country: 'India', role: 'AR', bat: 'RHB', bowl: 'Right-arm offbreak', age: 26, caps: 21, price: 5.25, stats: '410 IPL runs · SR 164.2' },
    { name: 'Deepak Chahar', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm medium', age: 34, caps: 95, price: 6.25, stats: '91 IPL wkts · Econ 7.98' },
  ],
  CSK: [
    { name: 'Ruturaj Gaikwad', country: 'India', role: 'BAT', bat: 'RHB', bowl: 'Right-arm offbreak', age: 29, caps: 80, price: 18.0, stats: '2,760 IPL runs · Avg 41.2' },
    { name: 'Ravindra Jadeja', country: 'India', role: 'AR', bat: 'LHB', bowl: 'Slow left-arm orthodox', age: 37, caps: 254, price: 18.0, stats: '3,110 runs · 171 wkts' },
    { name: 'Matheesha Pathirana', country: 'Sri Lanka', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast', age: 23, caps: 34, price: 13.0, stats: '51 IPL wkts · Econ 7.89' },
    { name: 'Shivam Dube', country: 'India', role: 'AR', bat: 'LHB', bowl: 'Right-arm medium', age: 33, caps: 79, price: 12.0, stats: '1,780 IPL runs · SR 149.3' },
    { name: 'Noor Ahmad', country: 'Afghanistan', role: 'BOWL', bat: 'RHB', bowl: 'Left-arm wrist-spin', age: 21, caps: 38, price: 10.0, stats: '49 IPL wkts · Econ 7.74' },
    { name: 'Devon Conway', country: 'New Zealand', role: 'WK', bat: 'LHB', bowl: 'Wicketkeeper', age: 35, caps: 37, price: 6.25, stats: '1,340 IPL runs · Avg 44.1' },
    { name: 'Khaleel Ahmed', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Left-arm fast-medium', age: 28, caps: 71, price: 4.8, stats: '89 IPL wkts · Econ 8.65' },
    { name: 'Anshul Kamboj', country: 'India', role: 'AR', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 25, caps: 18, price: 3.4, stats: '22 IPL wkts · Econ 8.10' },
  ],
  RCB: [
    { name: 'Virat Kohli', country: 'India', role: 'BAT', bat: 'RHB', bowl: 'Right-arm medium', age: 38, caps: 266, price: 21.0, stats: '8,450 IPL runs · Avg 39.2' },
    { name: 'Rajat Patidar', country: 'India', role: 'BAT', bat: 'RHB', bowl: 'Right-arm offbreak', age: 33, caps: 42, price: 11.0, stats: '1,180 IPL runs · SR 158.6' },
    { name: 'Josh Hazlewood', country: 'Australia', role: 'BOWL', bat: 'LHB', bowl: 'Right-arm fast-medium', age: 35, caps: 41, price: 12.5, stats: '54 IPL wkts · Econ 7.91' },
    { name: 'Phil Salt', country: 'England', role: 'WK', bat: 'RHB', bowl: 'Wicketkeeper', age: 30, caps: 36, price: 11.5, stats: '1,090 IPL runs · SR 175.4' },
    { name: 'Jitesh Sharma', country: 'India', role: 'WK', bat: 'RHB', bowl: 'Wicketkeeper', age: 33, caps: 54, price: 11.0, stats: '960 IPL runs · SR 154.1' },
    { name: 'Bhuvneshwar Kumar', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 36, caps: 190, price: 10.75, stats: '198 IPL wkts · Econ 7.58' },
    { name: 'Krunal Pandya', country: 'India', role: 'AR', bat: 'LHB', bowl: 'Slow left-arm orthodox', age: 35, caps: 141, price: 5.75, stats: '1,790 runs · 89 wkts' },
    { name: 'Yash Dayal', country: 'India', role: 'BOWL', bat: 'LHB', bowl: 'Left-arm fast-medium', age: 28, caps: 42, price: 5.0, stats: '46 IPL wkts · Econ 8.85' },
  ],
  KKR: [
    { name: 'Sunil Narine', country: 'West Indies', role: 'AR', bat: 'LHB', bowl: 'Right-arm offbreak', age: 38, caps: 191, price: 12.0, stats: '197 IPL wkts · Econ 6.72' },
    { name: 'Varun Chakaravarthy', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm legbreak', age: 35, caps: 86, price: 12.0, stats: '104 IPL wkts · Econ 7.45' },
    { name: 'Rinku Singh', country: 'India', role: 'BAT', bat: 'LHB', bowl: 'Right-arm offbreak', age: 29, caps: 60, price: 13.0, stats: '1,180 IPL runs · SR 148.9' },
    { name: 'Andre Russell', country: 'West Indies', role: 'AR', bat: 'RHB', bowl: 'Right-arm fast', age: 38, caps: 140, price: 12.0, stats: '2,650 runs · 128 wkts' },
    { name: 'Harshit Rana', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast', age: 24, caps: 34, price: 4.0, stats: '44 IPL wkts · Econ 8.78' },
    { name: 'Ramandeep Singh', country: 'India', role: 'AR', bat: 'RHB', bowl: 'Right-arm medium', age: 29, caps: 35, price: 4.0, stats: '380 IPL runs · SR 182.0' },
    { name: 'Angkrish Raghuvanshi', country: 'India', role: 'BAT', bat: 'RHB', bowl: 'Slow left-arm orthodox', age: 22, caps: 24, price: 3.0, stats: '520 IPL runs · SR 149.2' },
  ],
  DC: [
    { name: 'Axar Patel', country: 'India', role: 'AR', bat: 'LHB', bowl: 'Slow left-arm orthodox', age: 32, caps: 164, price: 16.5, stats: '1,910 runs · 138 wkts' },
    { name: 'Kuldeep Yadav', country: 'India', role: 'BOWL', bat: 'LHB', bowl: 'Left-arm wrist-spin', age: 31, caps: 98, price: 13.25, stats: '106 IPL wkts · Econ 7.98' },
    { name: 'KL Rahul', country: 'India', role: 'WK', bat: 'RHB', bowl: 'Wicketkeeper', age: 34, caps: 146, price: 14.0, stats: '5,120 IPL runs · Avg 45.4' },
    { name: 'Tristan Stubbs', country: 'South Africa', role: 'BAT', bat: 'RHB', bowl: 'Right-arm offbreak', age: 26, caps: 32, price: 10.0, stats: '740 IPL runs · SR 174.1' },
    { name: 'Mitchell Starc', country: 'Australia', role: 'BOWL', bat: 'LHB', bowl: 'Left-arm fast', age: 36, caps: 55, price: 11.75, stats: '72 IPL wkts · Econ 8.42' },
    { name: 'Abishek Porel', country: 'India', role: 'WK', bat: 'LHB', bowl: 'Wicketkeeper', age: 24, caps: 32, price: 4.0, stats: '680 IPL runs · SR 152.3' },
    { name: 'Ashutosh Sharma', country: 'India', role: 'AR', bat: 'RHB', bowl: 'Right-arm medium', age: 28, caps: 25, price: 3.8, stats: '445 IPL runs · SR 169.8' },
  ],
  PBKS: [
    { name: 'Shreyas Iyer', country: 'India', role: 'BAT', bat: 'RHB', bowl: 'Right-arm legbreak', age: 31, caps: 130, price: 18.0, stats: '3,610 IPL runs · SR 134.8' },
    { name: 'Arshdeep Singh', country: 'India', role: 'BOWL', bat: 'LHB', bowl: 'Left-arm fast-medium', age: 27, caps: 79, price: 18.0, stats: '96 IPL wkts · Econ 8.65' },
    { name: 'Yuzvendra Chahal', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm legbreak', age: 36, caps: 174, price: 14.0, stats: '221 IPL wkts · Econ 7.84' },
    { name: 'Marcus Stoinis', country: 'Australia', role: 'AR', bat: 'RHB', bowl: 'Right-arm medium', age: 37, caps: 110, price: 11.0, stats: '2,040 runs · 49 wkts' },
    { name: 'Shashank Singh', country: 'India', role: 'BAT', bat: 'RHB', bowl: 'Right-arm medium', age: 34, caps: 38, price: 5.5, stats: '790 IPL runs · SR 161.5' },
    { name: 'Prabhsimran Singh', country: 'India', role: 'WK', bat: 'RHB', bowl: 'Wicketkeeper', age: 26, caps: 48, price: 4.0, stats: '1,140 IPL runs · SR 149.6' },
    { name: 'Marco Jansen', country: 'South Africa', role: 'AR', bat: 'RHB', bowl: 'Left-arm fast', age: 26, caps: 35, price: 7.0, stats: '41 IPL wkts · SR 138.2' },
  ],
  RR: [
    { name: 'Sanju Samson', country: 'India', role: 'WK', bat: 'RHB', bowl: 'Wicketkeeper', age: 32, caps: 182, price: 18.0, stats: '4,790 IPL runs · SR 139.8' },
    { name: 'Yashasvi Jaiswal', country: 'India', role: 'BAT', bat: 'LHB', bowl: 'Right-arm legbreak', age: 24, caps: 67, price: 18.0, stats: '2,060 IPL runs · SR 153.4' },
    { name: 'Riyan Parag', country: 'India', role: 'AR', bat: 'RHB', bowl: 'Right-arm legbreak', age: 25, caps: 84, price: 14.0, stats: '1,480 IPL runs · SR 143.6' },
    { name: 'Dhruv Jurel', country: 'India', role: 'WK', bat: 'RHB', bowl: 'Wicketkeeper', age: 25, caps: 42, price: 14.0, stats: '690 IPL runs · SR 150.2' },
    { name: 'Shimron Hetmyer', country: 'West Indies', role: 'BAT', bat: 'LHB', bowl: 'Right-arm offbreak', age: 29, caps: 86, price: 11.0, stats: '1,450 IPL runs · SR 153.9' },
    { name: 'Jofra Archer', country: 'England', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast', age: 31, caps: 54, price: 12.5, stats: '65 IPL wkts · Econ 7.64' },
    { name: 'Sandeep Sharma', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm medium', age: 33, caps: 140, price: 4.0, stats: '152 IPL wkts · Econ 7.89' },
  ],
  SRH: [
    { name: 'Pat Cummins', country: 'Australia', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast', age: 33, caps: 72, price: 18.0, stats: '82 IPL wkts · Econ 8.51' },
    { name: 'Abhishek Sharma', country: 'India', role: 'AR', bat: 'LHB', bowl: 'Slow left-arm orthodox', age: 26, caps: 77, price: 14.0, stats: '1,790 IPL runs · SR 165.4' },
    { name: 'Travis Head', country: 'Australia', role: 'BAT', bat: 'LHB', bowl: 'Right-arm offbreak', age: 32, caps: 40, price: 14.0, stats: '1,280 IPL runs · SR 178.9' },
    { name: 'Heinrich Klaasen', country: 'South Africa', role: 'WK', bat: 'RHB', bowl: 'Wicketkeeper', age: 35, caps: 49, price: 18.0, stats: '1,390 IPL runs · SR 171.2' },
    { name: 'Nitish Kumar Reddy', country: 'India', role: 'AR', bat: 'RHB', bowl: 'Right-arm medium', age: 23, caps: 29, price: 6.0, stats: '620 IPL runs · SR 144.8' },
    { name: 'Ishan Kishan', country: 'India', role: 'WK', bat: 'LHB', bowl: 'Wicketkeeper', age: 28, caps: 119, price: 11.25, stats: '2,980 IPL runs · SR 137.4' },
    { name: 'Harshal Patel', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 36, caps: 120, price: 8.0, stats: '154 IPL wkts · Econ 8.71' },
  ],
  GT: [
    { name: 'Shubman Gill', country: 'India', role: 'BAT', bat: 'RHB', bowl: 'Right-arm offbreak', age: 27, caps: 118, price: 16.5, stats: '3,680 IPL runs · Avg 38.4' },
    { name: 'Rashid Khan', country: 'Afghanistan', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm legbreak', age: 28, caps: 136, price: 18.0, stats: '169 IPL wkts · Econ 6.84' },
    { name: 'Sai Sudharsan', country: 'India', role: 'BAT', bat: 'LHB', bowl: 'Right-arm legbreak', age: 25, caps: 40, price: 8.5, stats: '1,490 IPL runs · Avg 46.2' },
    { name: 'Jos Buttler', country: 'England', role: 'WK', bat: 'RHB', bowl: 'Wicketkeeper', age: 36, caps: 121, price: 15.75, stats: '4,020 IPL runs · SR 149.1' },
    { name: 'Mohammed Siraj', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast', age: 32, caps: 108, price: 12.25, stats: '112 IPL wkts · Econ 8.58' },
    { name: 'Kagiso Rabada', country: 'South Africa', role: 'BOWL', bat: 'LHB', bowl: 'Right-arm fast', age: 31, caps: 92, price: 10.75, stats: '126 IPL wkts · Econ 8.39' },
    { name: 'Rahul Tewatia', country: 'India', role: 'AR', bat: 'LHB', bowl: 'Right-arm legbreak', age: 33, caps: 107, price: 4.0, stats: '1,120 IPL runs · SR 138.9' },
  ],
  LSG: [
    { name: 'Rishabh Pant', country: 'India', role: 'WK', bat: 'LHB', bowl: 'Wicketkeeper', age: 29, caps: 125, price: 21.0, stats: '3,690 IPL runs · SR 148.6' },
    { name: 'Nicholas Pooran', country: 'West Indies', role: 'WK', bat: 'LHB', bowl: 'Wicketkeeper', age: 31, caps: 90, price: 18.0, stats: '2,180 IPL runs · SR 167.2' },
    { name: 'Mayank Yadav', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast', age: 24, caps: 18, price: 11.0, stats: '26 IPL wkts · 154 km/h' },
    { name: 'Ravi Bishnoi', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm legbreak', age: 26, caps: 80, price: 11.0, stats: '84 IPL wkts · Econ 7.72' },
    { name: 'Avesh Khan', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 29, caps: 76, price: 9.75, stats: '89 IPL wkts · Econ 8.88' },
    { name: 'Mitchell Marsh', country: 'Australia', role: 'AR', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 35, caps: 56, price: 6.4, stats: '1,080 runs · 42 wkts' },
    { name: 'Ayush Badoni', country: 'India', role: 'BAT', bat: 'RHB', bowl: 'Right-arm offbreak', age: 26, caps: 56, price: 4.0, stats: '960 IPL runs · SR 139.5' },
  ],
};

// Official 39 Sets for Mini Auction 2027 (summing to exactly 282 players)
interface SetSpec {
  setNumber: number;
  setName: string;
  count: number;
  rolePool: PlayerRole[];
  overseasRate: number; // 0 to 1
  basePrices: number[];
  capped: boolean;
}

const MINI_SET_SPECS: SetSpec[] = [
  { setNumber: 1, setName: 'Marquee Batters', count: 6, rolePool: ['BAT'], overseasRate: 0.5, basePrices: [2.0, 1.5], capped: true },
  { setNumber: 2, setName: 'Marquee All-Rounders', count: 7, rolePool: ['AR'], overseasRate: 0.57, basePrices: [2.0, 1.5], capped: true },
  { setNumber: 3, setName: 'Marquee Fast Bowlers', count: 6, rolePool: ['BOWL'], overseasRate: 0.5, basePrices: [2.0, 1.5], capped: true },
  { setNumber: 4, setName: 'Marquee Spinners & WKs', count: 6, rolePool: ['BOWL', 'WK'], overseasRate: 0.5, basePrices: [2.0, 1.5], capped: true },
  { setNumber: 5, setName: 'Capped Batters — Set 1', count: 8, rolePool: ['BAT'], overseasRate: 0.5, basePrices: [1.5, 1.25, 1.0], capped: true },
  { setNumber: 6, setName: 'Capped All-Rounders — Set 1', count: 8, rolePool: ['AR'], overseasRate: 0.5, basePrices: [1.5, 1.25, 1.0], capped: true },
  { setNumber: 7, setName: 'Capped Wicketkeepers — Set 1', count: 7, rolePool: ['WK'], overseasRate: 0.57, basePrices: [1.5, 1.0, 0.75], capped: true },
  { setNumber: 8, setName: 'Capped Fast Bowlers — Set 1', count: 8, rolePool: ['BOWL'], overseasRate: 0.5, basePrices: [1.5, 1.25, 1.0], capped: true },
  { setNumber: 9, setName: 'Capped Spinners — Set 1', count: 7, rolePool: ['BOWL'], overseasRate: 0.43, basePrices: [1.25, 1.0, 0.75], capped: true },
  { setNumber: 10, setName: 'Uncapped Batters — Set 1', count: 8, rolePool: ['BAT'], overseasRate: 0, basePrices: [0.5, 0.4, 0.3], capped: false },
  { setNumber: 11, setName: 'Uncapped All-Rounders — Set 1', count: 8, rolePool: ['AR'], overseasRate: 0, basePrices: [0.5, 0.4, 0.3], capped: false },
  { setNumber: 12, setName: 'Uncapped Wicketkeepers — Set 1', count: 7, rolePool: ['WK'], overseasRate: 0, basePrices: [0.4, 0.3], capped: false },
  { setNumber: 13, setName: 'Uncapped Fast Bowlers — Set 1', count: 8, rolePool: ['BOWL'], overseasRate: 0, basePrices: [0.5, 0.4, 0.3], capped: false },
  { setNumber: 14, setName: 'Uncapped Spinners — Set 1', count: 7, rolePool: ['BOWL'], overseasRate: 0, basePrices: [0.4, 0.3], capped: false },
  { setNumber: 15, setName: 'Capped Batters — Set 2', count: 8, rolePool: ['BAT'], overseasRate: 0.62, basePrices: [1.0, 0.75], capped: true },
  { setNumber: 16, setName: 'Capped All-Rounders — Set 2', count: 8, rolePool: ['AR'], overseasRate: 0.62, basePrices: [1.0, 0.75], capped: true },
  { setNumber: 17, setName: 'Capped Wicketkeepers — Set 2', count: 6, rolePool: ['WK'], overseasRate: 0.5, basePrices: [1.0, 0.75, 0.5], capped: true },
  { setNumber: 18, setName: 'Capped Fast Bowlers — Set 2', count: 8, rolePool: ['BOWL'], overseasRate: 0.62, basePrices: [1.0, 0.75], capped: true },
  { setNumber: 19, setName: 'Capped Spinners — Set 2', count: 7, rolePool: ['BOWL'], overseasRate: 0.57, basePrices: [0.75, 0.5], capped: true },
  { setNumber: 20, setName: 'Uncapped Batters — Set 2', count: 8, rolePool: ['BAT'], overseasRate: 0, basePrices: [0.3, 0.4], capped: false },
  { setNumber: 21, setName: 'Uncapped All-Rounders — Set 2', count: 8, rolePool: ['AR'], overseasRate: 0, basePrices: [0.3, 0.4], capped: false },
  { setNumber: 22, setName: 'Uncapped Wicketkeepers — Set 2', count: 6, rolePool: ['WK'], overseasRate: 0, basePrices: [0.3], capped: false },
  { setNumber: 23, setName: 'Uncapped Fast Bowlers — Set 2', count: 8, rolePool: ['BOWL'], overseasRate: 0, basePrices: [0.3, 0.4], capped: false },
  { setNumber: 24, setName: 'Uncapped Spinners — Set 2', count: 7, rolePool: ['BOWL'], overseasRate: 0, basePrices: [0.3], capped: false },
  { setNumber: 25, setName: 'Overseas Power Hitters', count: 7, rolePool: ['BAT', 'WK'], overseasRate: 1.0, basePrices: [1.25, 1.0, 0.75], capped: true },
  { setNumber: 26, setName: 'Overseas Pace & Death Bowlers', count: 7, rolePool: ['BOWL'], overseasRate: 1.0, basePrices: [1.25, 1.0, 0.75], capped: true },
  { setNumber: 27, setName: 'Overseas Seam All-Rounders', count: 7, rolePool: ['AR'], overseasRate: 1.0, basePrices: [1.0, 0.75], capped: true },
  { setNumber: 28, setName: 'Overseas Mystery Spinners', count: 6, rolePool: ['BOWL'], overseasRate: 1.0, basePrices: [1.0, 0.75, 0.5], capped: true },
  { setNumber: 29, setName: 'Domestic Syed Mushtaq Ali Stars', count: 8, rolePool: ['BAT', 'AR'], overseasRate: 0, basePrices: [0.4, 0.3], capped: false },
  { setNumber: 30, setName: 'Domestic Ranji & Death Pacers', count: 8, rolePool: ['BOWL'], overseasRate: 0, basePrices: [0.4, 0.3], capped: false },
  { setNumber: 31, setName: 'U-19 World Cup Prospects', count: 7, rolePool: ['BAT', 'AR', 'BOWL', 'WK'], overseasRate: 0.28, basePrices: [0.3], capped: false },
  { setNumber: 32, setName: 'Associate & Emerging T20 Stars', count: 7, rolePool: ['AR', 'BOWL', 'BAT'], overseasRate: 1.0, basePrices: [0.5, 0.3], capped: true },
  { setNumber: 33, setName: 'Capped Utility All-Rounders — Set 3', count: 7, rolePool: ['AR'], overseasRate: 0.43, basePrices: [0.75, 0.5], capped: true },
  { setNumber: 34, setName: 'Capped Middle-Order Batters — Set 3', count: 7, rolePool: ['BAT'], overseasRate: 0.43, basePrices: [0.75, 0.5], capped: true },
  { setNumber: 35, setName: 'Capped Backup Keepers — Set 3', count: 6, rolePool: ['WK'], overseasRate: 0.33, basePrices: [0.5, 0.3], capped: true },
  { setNumber: 36, setName: 'Accelerated Domestic Batters', count: 8, rolePool: ['BAT'], overseasRate: 0, basePrices: [0.3], capped: false },
  { setNumber: 37, setName: 'Accelerated Domestic All-Rounders', count: 8, rolePool: ['AR'], overseasRate: 0, basePrices: [0.3], capped: false },
  { setNumber: 38, setName: 'Accelerated Domestic Bowlers', count: 7, rolePool: ['BOWL'], overseasRate: 0, basePrices: [0.3], capped: false },
  { setNumber: 39, setName: 'Final Accelerated Reserve Pool', count: 7, rolePool: ['BAT', 'BOWL', 'AR', 'WK'], overseasRate: 0.25, basePrices: [0.3], capped: false },
];

// Named marquee & prominent players in the Mini 2027 pool so Set 1-9 feel immediately recognizable
const NAMED_MINI_POOL: Array<{
  name: string;
  country: string;
  role: PlayerRole;
  bat: string;
  bowl: string;
  age: number;
  caps: number;
  base: number;
  stats: string;
}> = [
  // Set 1: Marquee Batters (6)
  { name: 'David Miller', country: 'South Africa', role: 'BAT', bat: 'LHB', bowl: 'Right-arm offbreak', age: 37, caps: 141, base: 2.0, stats: '3,090 IPL runs · SR 140.2' },
  { name: 'Faf du Plessis', country: 'South Africa', role: 'BAT', bat: 'RHB', bowl: 'Right-arm legbreak', age: 42, caps: 154, base: 2.0, stats: '4,780 IPL runs · SR 136.4' },
  { name: 'Jake Fraser-McGurk', country: 'Australia', role: 'BAT', bat: 'RHB', bowl: 'Right-arm legbreak', age: 24, caps: 21, base: 2.0, stats: '590 IPL runs · SR 204.8' },
  { name: 'Venkatesh Iyer', country: 'India', role: 'BAT', bat: 'LHB', bowl: 'Right-arm medium', age: 31, caps: 62, base: 2.0, stats: '1,490 IPL runs · SR 138.2' },
  { name: 'Prithvi Shaw', country: 'India', role: 'BAT', bat: 'RHB', bowl: 'Right-arm offbreak', age: 27, caps: 82, base: 1.5, stats: '1,960 IPL runs · SR 147.1' },
  { name: 'Harry Brook', country: 'England', role: 'BAT', bat: 'RHB', bowl: 'Right-arm medium', age: 27, caps: 24, base: 2.0, stats: '520 IPL runs · SR 144.8' },

  // Set 2: Marquee All-Rounders (7)
  { name: 'Liam Livingstone', country: 'England', role: 'AR', bat: 'RHB', bowl: 'Right-arm legbreak', age: 33, caps: 48, base: 2.0, stats: '1,140 runs · 19 wkts' },
  { name: 'Glenn Maxwell', country: 'Australia', role: 'AR', bat: 'RHB', bowl: 'Right-arm offbreak', age: 38, caps: 144, base: 2.0, stats: '2,890 runs · 41 wkts' },
  { name: 'Sam Curran', country: 'England', role: 'AR', bat: 'LHB', bowl: 'Left-arm medium-fast', age: 28, caps: 64, base: 2.0, stats: '995 runs · 63 wkts' },
  { name: 'Cameron Green', country: 'Australia', role: 'AR', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 27, caps: 34, base: 2.0, stats: '785 runs · 21 wkts' },
  { name: 'Washington Sundar', country: 'India', role: 'AR', bat: 'LHB', bowl: 'Right-arm offbreak', age: 27, caps: 69, base: 1.5, stats: '470 runs · 44 wkts' },
  { name: 'Shardul Thakur', country: 'India', role: 'AR', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 35, caps: 102, base: 1.5, stats: '101 IPL wkts · SR 139.0' },
  { name: 'Rachin Ravindra', country: 'New Zealand', role: 'AR', bat: 'LHB', bowl: 'Slow left-arm orthodox', age: 27, caps: 22, base: 1.5, stats: '510 IPL runs · SR 151.4' },

  // Set 3: Marquee Fast Bowlers (6)
  { name: 'Mohammed Shami', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast', age: 36, caps: 121, base: 2.0, stats: '139 IPL wkts · Econ 8.41' },
  { name: 'Trent Boult', country: 'New Zealand', role: 'BOWL', bat: 'RHB', bowl: 'Left-arm fast-medium', age: 37, caps: 118, base: 2.0, stats: '139 IPL wkts · Powerplay specialist' },
  { name: 'T Natarajan', country: 'India', role: 'BOWL', bat: 'LHB', bowl: 'Left-arm fast-medium', age: 35, caps: 68, base: 1.5, stats: '75 IPL wkts · Yorker specialist' },
  { name: 'Anrich Nortje', country: 'South Africa', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast', age: 33, caps: 52, base: 2.0, stats: '66 IPL wkts · 152 km/h' },
  { name: 'Prasidh Krishna', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast', age: 30, caps: 62, base: 1.5, stats: '64 IPL wkts · Econ 8.62' },
  { name: 'Lockie Ferguson', country: 'New Zealand', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast', age: 35, caps: 50, base: 2.0, stats: '54 IPL wkts · 151 km/h' },

  // Set 4: Marquee Spinners & WKs (6)
  { name: 'Quinton de Kock', country: 'South Africa', role: 'WK', bat: 'LHB', bowl: 'Wicketkeeper', age: 33, caps: 115, base: 2.0, stats: '3,360 IPL runs · SR 135.2' },
  { name: 'Jonny Bairstow', country: 'England', role: 'WK', bat: 'RHB', bowl: 'Wicketkeeper', age: 37, caps: 56, base: 2.0, stats: '1,690 IPL runs · SR 146.1' },
  { name: 'Wanindu Hasaranga', country: 'Sri Lanka', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm legbreak', age: 29, caps: 38, base: 2.0, stats: '49 IPL wkts · Econ 7.89' },
  { name: 'Maheesh Theekshana', country: 'Sri Lanka', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm offbreak', age: 26, caps: 41, base: 1.5, stats: '39 IPL wkts · Econ 7.64' },
  { name: 'Rahmanullah Gurbaz', country: 'Afghanistan', role: 'WK', bat: 'RHB', bowl: 'Wicketkeeper', age: 25, caps: 26, base: 1.5, stats: '580 IPL runs · SR 142.3' },
  { name: 'Rahul Chahar', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm legbreak', age: 27, caps: 82, base: 1.5, stats: '78 IPL wkts · Econ 7.68' },

  // Set 5: Capped Batters — Set 1 (8)
  { name: 'Devon Conway', country: 'New Zealand', role: 'BAT', bat: 'LHB', bowl: 'Right-arm medium', age: 35, caps: 37, base: 1.5, stats: '1,340 IPL runs · Avg 44.1' },
  { name: 'Aiden Markram', country: 'South Africa', role: 'BAT', bat: 'RHB', bowl: 'Right-arm offbreak', age: 32, caps: 56, base: 1.5, stats: '1,290 IPL runs · SR 134.8' },
  { name: 'Devdutt Padikkal', country: 'India', role: 'BAT', bat: 'LHB', bowl: 'Right-arm offbreak', age: 26, caps: 71, base: 1.0, stats: '1,710 IPL runs · SR 127.6' },
  { name: 'Rahul Tripathi', country: 'India', role: 'BAT', bat: 'RHB', bowl: 'Right-arm medium', age: 35, caps: 102, base: 1.0, stats: '2,320 IPL runs · SR 140.4' },
  { name: 'Rovman Powell', country: 'West Indies', role: 'BAT', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 33, caps: 34, base: 1.5, stats: '540 IPL runs · SR 151.8' },
  { name: 'Tim David', country: 'Australia', role: 'BAT', bat: 'RHB', bowl: 'Right-arm offbreak', age: 30, caps: 46, base: 1.5, stats: '860 IPL runs · SR 173.4' },
  { name: 'Nitish Rana', country: 'India', role: 'BAT', bat: 'LHB', bowl: 'Right-arm offbreak', age: 32, caps: 114, base: 1.25, stats: '2,790 IPL runs · SR 135.9' },
  { name: 'Finn Allen', country: 'New Zealand', role: 'BAT', bat: 'RHB', bowl: 'Right-arm medium', age: 27, caps: 14, base: 1.0, stats: 'T20I SR 164.2 · Opener' },
];

const INDIAN_FIRST = [
  'Aarav', 'Aditya', 'Akash', 'Aman', 'Aniket', 'Anmol', 'Arjun', 'Arpit', 'Aryan', 'Atharva',
  'Ayush', 'Bhavesh', 'Chetan', 'Darshan', 'Deepak', 'Dev', 'Dhruv', 'Divyansh', 'Gaurav', 'Harsh',
  'Harshvardhan', 'Himanshu', 'Hrithik', 'Ishaan', 'Jatin', 'Karan', 'Kartik', 'Keshav', 'Kunal', 'Lakshya',
  'Madhav', 'Manan', 'Manish', 'Mayank', 'Mihir', 'Mohit', 'Nakul', 'Nikhil', 'Nitin', 'Omkar',
  'Parth', 'Pranav', 'Prashant', 'Prateek', 'Priyansh', 'Raghav', 'Raj', 'Rajan', 'Rakesh', 'Ranveer',
  'Rishabh', 'Rohan', 'Ronit', 'Rudra', 'Sachin', 'Sahil', 'Saksham', 'Samarth', 'Sameer', 'Sanchit',
  'Sanket', 'Sarthak', 'Satyam', 'Saurabh', 'Shaurya', 'Shivam', 'Shubham', 'Siddharth', 'Soham', 'Sumit',
  'Suraj', 'Swapnil', 'Tanmay', 'Tanishq', 'Tushar', 'Uday', 'Utkarsh', 'Vaibhav', 'Varun', 'Vedant',
  'Vicky', 'Vidit', 'Vignesh', 'Vijay', 'Vikram', 'Vinay', 'Vineet', 'Vipul', 'Vishal', 'Vivek',
  'Yash', 'Yashwant', 'Yuvraj', 'Zeeshan', 'Abhinav', 'Akshay', 'Anirudh', 'Ashwin', 'Chirag', 'Dinesh',
];

const INDIAN_LAST = [
  'Sharma', 'Verma', 'Patel', 'Singh', 'Yadav', 'Kumar', 'Gupta', 'Reddy', 'Nair', 'Iyer',
  'Kulkarni', 'Deshmukh', 'Joshi', 'Mishra', 'Tiwari', 'Pandey', 'Chauhan', 'Rathore', 'Thakur', 'Mehta',
  'Agarwal', 'Bansal', 'Choudhary', 'Dubey', 'Garg', 'Jain', 'Kapoor', 'Khanna', 'Malhotra', 'Saxena',
  'Shukla', 'Sinha', 'Srivastava', 'Tripathi', 'Upadhyay', 'Bhatt', 'Bisht', 'Rawat', 'Negi', 'Rana',
  'Gill', 'Sandhu', 'Brar', 'Dhillon', 'Grewal', 'Sidhu', 'Mann', 'Kamboj', 'hooda', 'Bishnoi',
  'Kamble', 'Pawar', 'Shinde', 'Gaikwad', 'Jadhav', 'Sawant', 'Raut', 'Chavan', 'Patil', 'Bhosale',
  'Menon', 'Pillai', 'Warrier', 'Nambiar', 'Gowda', 'Hegde', 'Shetty', 'Rao', 'Naidu', 'Raju',
  'Das', 'Bose', 'Sen', 'Ghosh', 'Chatterjee', 'Mukherjee', 'Roy', 'Dutta', 'Sarkar', 'Mondal',
];

const OVERSEAS_POOL: Array<{ name: string; country: string }> = [
  { name: 'Will Jacks', country: 'England' },
  { name: 'Gerald Coetzee', country: 'South Africa' },
  { name: 'Spencer Johnson', country: 'Australia' },
  { name: 'Nandre Burger', country: 'South Africa' },
  { name: 'Azmatullah Omarzai', country: 'Afghanistan' },
  { name: 'Fazalhaq Farooqi', country: 'Afghanistan' },
  { name: 'Matthew Short', country: 'Australia' },
  { name: 'Aaron Hardie', country: 'Australia' },
  { name: 'Ben Duckett', country: 'England' },
  { name: 'Jamie Smith', country: 'England' },
  { name: 'Jacob Bethell', country: 'England' },
  { name: 'Gus Atkinson', country: 'England' },
  { name: 'Brydon Carse', country: 'England' },
  { name: 'Reece Topley', country: 'England' },
  { name: 'Olly Stone', country: 'England' },
  { name: 'Chris Woakes', country: 'England' },
  { name: 'Adil Rashid', country: 'England' },
  { name: 'Glenn Phillips', country: 'New Zealand' },
  { name: 'Daryl Mitchell', country: 'New Zealand' },
  { name: 'Mitchell Santner', country: 'New Zealand' },
  { name: 'Will O’Rourke', country: 'New Zealand' },
  { name: 'Matt Henry', country: 'New Zealand' },
  { name: 'Nathan Smith', country: 'New Zealand' },
  { name: 'Adam Milne', country: 'New Zealand' },
  { name: 'Ish Sodhi', country: 'New Zealand' },
  { name: 'Tim Seifert', country: 'New Zealand' },
  { name: 'Rassie van der Dussen', country: 'South Africa' },
  { name: 'Ryan Baartman', country: 'South Africa' },
  { name: 'Kwena Maphaka', country: 'South Africa' },
  { name: 'Lungi Ngidi', country: 'South Africa' },
  { name: 'Tabraiz Shamsi', country: 'South Africa' },
  { name: 'Keshav Maharaj', country: 'South Africa' },
  { name: 'Donovan Ferreira', country: 'South Africa' },
  { name: 'Dewald Brevis', country: 'South Africa' },
  { name: 'Xavier Bartlett', country: 'Australia' },
  { name: 'Nathan Ellis', country: 'Australia' },
  { name: 'Jhye Richardson', country: 'Australia' },
  { name: 'Lance Morris', country: 'Australia' },
  { name: 'Adam Zampa', country: 'Australia' },
  { name: 'Tanveer Sangha', country: 'Australia' },
  { name: 'Cooper Connolly', country: 'Australia' },
  { name: 'Josh Inglis', country: 'Australia' },
  { name: 'Alex Carey', country: 'Australia' },
  { name: 'Ashton Turner', country: 'Australia' },
  { name: 'Romario Shepherd', country: 'West Indies' },
  { name: 'Sherfane Rutherford', country: 'West Indies' },
  { name: 'Shamar Joseph', country: 'West Indies' },
  { name: 'Alzarri Joseph', country: 'West Indies' },
  { name: 'Akeal Hosein', country: 'West Indies' },
  { name: 'Gudakesh Motie', country: 'West Indies' },
  { name: 'Jason Holder', country: 'West Indies' },
  { name: 'Kyle Mayers', country: 'West Indies' },
  { name: 'Brandon King', country: 'West Indies' },
  { name: 'Shai Hope', country: 'West Indies' },
  { name: 'Johnson Charles', country: 'West Indies' },
  { name: 'Pathum Nissanka', country: 'Sri Lanka' },
  { name: 'Charith Asalanka', country: 'Sri Lanka' },
  { name: 'Kamindu Mendis', country: 'Sri Lanka' },
  { name: 'Kusal Mendis', country: 'Sri Lanka' },
  { name: 'Dunith Wellalage', country: 'Sri Lanka' },
  { name: 'Dushmantha Chameera', country: 'Sri Lanka' },
  { name: 'Nuwan Thushara', country: 'Sri Lanka' },
  { name: 'Dilshan Madushanka', country: 'Sri Lanka' },
  { name: 'Mujeeb Ur Rahman', country: 'Afghanistan' },
  { name: 'Allah Ghazanfar', country: 'Afghanistan' },
  { name: 'Naveen-ul-Haq', country: 'Afghanistan' },
  { name: 'Gulbadin Naib', country: 'Afghanistan' },
  { name: 'Ibrahim Zadran', country: 'Afghanistan' },
  { name: 'Mustafizur Rahman', country: 'Bangladesh' },
  { name: 'Taskin Ahmed', country: 'Bangladesh' },
  { name: 'Shoriful Islam', country: 'Bangladesh' },
  { name: 'Rishad Hossain', country: 'Bangladesh' },
  { name: 'Sikandar Raza', country: 'Zimbabwe' },
  { name: 'Blessing Muzarabani', country: 'Zimbabwe' },
  { name: 'Josh Little', country: 'Ireland' },
  { name: 'Mark Adair', country: 'Ireland' },
  { name: 'Paul Stirling', country: 'Ireland' },
  { name: 'Brandon McMullen', country: 'Scotland' },
  { name: 'Bas de Leede', country: 'Netherlands' },
  { name: 'Saurabh Netravalkar', country: 'USA' },
  { name: 'Aaron Jones', country: 'USA' },
  { name: 'Gerhard Erasmus', country: 'Namibia' },
  { name: 'Dipendra Singh Airee', country: 'Nepal' },
  { name: 'Sandeep Lamichhane', country: 'Nepal' },
];

const EXTRA_INDIAN_STARS: string[] = [
  'Mayank Agarwal', 'Manish Pandey', 'Ajinkya Rahane', 'Umesh Yadav', 'Ishant Sharma',
  'Amit Mishra', 'Piyush Chawla', 'Karn Sharma', 'Jaydev Unadkat', 'Shivam Mavi',
  'Kamlesh Nagarkoti', 'Chetan Sakariya', 'Kartik Tyagi', 'Umran Malik', 'Yash Thakur',
  'Mohsin Khan', 'Akash Deep', 'Mukesh Kumar', 'Mukesh Choudhary', 'Simarjeet Singh',
  'Vaibhav Arora', 'Rasikh Salam', 'Suyash Sharma', 'Manav Suthar', 'Kumar Kartikeya',
  'Sai Kishore', 'Shahbaz Ahmed', 'Swapnil Singh', 'Vijay Shankar', 'Deepak Hooda',
  'Abdul Samad', 'Shahrukh Khan', 'Sarfaraz Khan', 'Musheer Khan', 'Sameer Rizvi',
  'Nehal Wadhera', 'Vishnu Vinod', 'Anuj Rawat', 'KS Bharat', 'Narayan Jagadeesan',
  'Pravin Dubey', 'Darshan Nalkande', 'Arjun Tendulkar', 'Hrithik Shokeen', 'Tanush Kotian',
  'Shams Mulani', 'Priyansh Arya', 'Suryansh Shedge', 'Vipraj Nigam', 'Digvesh Rathi',
  'Ashwani Kumar', 'Vignesh Puthur', 'Vaibhav Suryavanshi', 'C Andre Siddarth', 'Shaik Rasheed',
  'Nishant Sindhu', 'Rajvardhan Hangargekar', 'Arshin Kulkarni', 'Robin Minz', 'Swastik Chikara',
  'Manoj Bhandage', 'Abhinav Manohar', 'Atharva Taide', 'Prerak Mankad', 'Yudhvir Singh',
  'Akash Madhwal', 'Kuldeep Sen', 'Navdeep Saini', 'Siddarth Kaul', 'Basil Thampi',
  'Murugan Ashwin', 'Shreyas Gopal', 'Mayank Markande', 'Jalaj Saxena', 'Harpreet Brar',
  'Prashant Solanki', 'Vivrant Sharma', 'Sanvir Singh', 'Anmolpreet Singh', 'Nehal Verma',
];

function buildBowlingStyle(role: PlayerRole, seed: number): string {
  if (role === 'WK') return 'Wicketkeeper';
  if (role === 'BAT') {
    const opts = ['Right-arm offbreak', 'Right-arm medium', 'Right-arm legbreak'];
    return opts[seed % opts.length];
  }
  if (role === 'AR') {
    const opts = ['Right-arm fast-medium', 'Slow left-arm orthodox', 'Right-arm offbreak', 'Right-arm legbreak'];
    return opts[seed % opts.length];
  }
  const bowlOpts = [
    'Right-arm fast',
    'Left-arm fast-medium',
    'Right-arm legbreak',
    'Slow left-arm orthodox',
    'Right-arm fast-medium',
    'Left-arm wrist-spin',
  ];
  return bowlOpts[seed % bowlOpts.length];
}

function buildStatsSummary(role: PlayerRole, capped: boolean, seed: number): string {
  if (role === 'BAT' || role === 'WK') {
    const runs = capped ? 420 + ((seed * 137) % 2100) : 180 + ((seed * 89) % 720);
    const sr = 128 + ((seed * 19) % 42);
    return `${runs.toLocaleString()} T20 runs · SR ${sr}.${(seed * 3) % 10}`;
  }
  if (role === 'BOWL') {
    const wkts = capped ? 28 + ((seed * 23) % 95) : 12 + ((seed * 17) % 44);
    const econ = 7 + ((seed % 2) === 0 ? 0 : 1);
    const dec = 15 + ((seed * 13) % 80);
    return `${wkts} T20 wkts · Econ ${econ}.${dec}`;
  }
  const runs = capped ? 350 + ((seed * 113) % 1400) : 140 + ((seed * 67) % 520);
  const wkts = capped ? 18 + ((seed * 19) % 62) : 9 + ((seed * 11) % 29);
  return `${runs} runs · ${wkts} T20 wkts`;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

const KNOWN_BATTING_POSITIONS: Record<string, string> = {
  // Retained MI
  'Rohit Sharma': 'Opener',
  'Suryakumar Yadav': 'No. 3–4',
  'Jasprit Bumrah': 'Lower Order',
  'Hardik Pandya': 'Finisher (5–7)',
  'Tilak Varma': 'Middle Order',
  'Trent Boult': 'Lower Order',
  'Ryan Rickelton': 'Opener',
  'Naman Dhir': 'Middle Order',
  'Deepak Chahar': 'Lower Order',
  // Retained CSK
  'Ruturaj Gaikwad': 'Opener',
  'Ravindra Jadeja': 'No. 6–7',
  'Matheesha Pathirana': 'Lower Order',
  'Shivam Dube': 'Middle Order',
  'Noor Ahmad': 'Lower Order',
  'Devon Conway': 'Opener',
  'Khaleel Ahmed': 'Lower Order',
  'Anshul Kamboj': 'Lower Order',
  // Retained RCB
  'Virat Kohli': 'Opener',
  'Rajat Patidar': 'Top 3',
  'Josh Hazlewood': 'Lower Order',
  'Phil Salt': 'Opener',
  'Jitesh Sharma': 'Finisher (5–7)',
  'Bhuvneshwar Kumar': 'Lower Order',
  'Krunal Pandya': 'No. 6–7',
  'Yash Dayal': 'Lower Order',
  // Retained KKR
  'Sunil Narine': 'Opener',
  'Varun Chakaravarthy': 'Lower Order',
  'Rinku Singh': 'Finisher (5–6)',
  'Andre Russell': 'Finisher (6–7)',
  'Harshit Rana': 'Lower Order',
  'Ramandeep Singh': 'Finisher (6–8)',
  'Angkrish Raghuvanshi': 'Top 3',
  // Retained DC
  'Axar Patel': 'No. 6–7',
  'Kuldeep Yadav': 'Lower Order',
  'KL Rahul': 'Opener',
  'Tristan Stubbs': 'Finisher (5–6)',
  'Mitchell Starc': 'Lower Order',
  'Abishek Porel': 'Opener / No. 3',
  'Ashutosh Sharma': 'Finisher (6–7)',
  // Retained PBKS
  'Shreyas Iyer': 'Top 3',
  'Arshdeep Singh': 'Lower Order',
  'Yuzvendra Chahal': 'Lower Order',
  'Marcus Stoinis': 'No. 5–6',
  'Shashank Singh': 'Finisher (5–7)',
  'Prabhsimran Singh': 'Opener',
  'Marco Jansen': 'No. 7–8',
  // Retained RR
  'Sanju Samson': 'Opener / No. 3',
  'Yashasvi Jaiswal': 'Opener',
  'Riyan Parag': 'No. 4–5',
  'Dhruv Jurel': 'Finisher (5–6)',
  'Shimron Hetmyer': 'Finisher (5–6)',
  'Jofra Archer': 'Lower Order',
  'Sandeep Sharma': 'Lower Order',
  // Retained SRH
  'Pat Cummins': 'Lower Order',
  'Abhishek Sharma': 'Opener',
  'Travis Head': 'Opener',
  'Heinrich Klaasen': 'No. 4–5',
  'Nitish Kumar Reddy': 'No. 4–5',
  'Ishan Kishan': 'Opener / No. 3',
  'Harshal Patel': 'Lower Order',
  // Retained GT
  'Shubman Gill': 'Opener',
  'Rashid Khan': 'Lower Order',
  'Sai Sudharsan': 'Opener / No. 3',
  'Jos Buttler': 'Opener',
  'Mohammed Siraj': 'Lower Order',
  'Kagiso Rabada': 'Lower Order',
  'Rahul Tewatia': 'Finisher (6–7)',
  // Retained LSG
  'Rishabh Pant': 'No. 3–4',
  'Nicholas Pooran': 'No. 3–4',
  'Mayank Yadav': 'Lower Order',
  'Ravi Bishnoi': 'Lower Order',
  'Avesh Khan': 'Lower Order',
  'Mitchell Marsh': 'Opener / No. 3',
  'Ayush Badoni': 'Middle Order',
  // Named Mini Pool
  'David Miller': 'Finisher (5–6)',
  'Faf du Plessis': 'Opener',
  'Jake Fraser-McGurk': 'Opener',
  'Venkatesh Iyer': 'Opener / No. 3',
  'Prithvi Shaw': 'Opener',
  'Harry Brook': 'Middle Order',
  'Liam Livingstone': 'No. 5–6',
  'Glenn Maxwell': 'No. 4–5',
  'Sam Curran': 'No. 6–7',
  'Cameron Green': 'Top 3',
  'Washington Sundar': 'No. 6–7',
  'Shardul Thakur': 'No. 7–8',
  'Rachin Ravindra': 'Opener',
  'Mohammed Shami': 'Lower Order',
  'T Natarajan': 'Lower Order',
  'Anrich Nortje': 'Lower Order',
  'Prasidh Krishna': 'Lower Order',
  'Lockie Ferguson': 'Lower Order',
  'Quinton de Kock': 'Opener',
  'Jonny Bairstow': 'Opener',
  'Wanindu Hasaranga': 'No. 7–8',
  'Maheesh Theekshana': 'Lower Order',
  'Rahmanullah Gurbaz': 'Opener',
  'Rahul Chahar': 'Lower Order',
  'Aiden Markram': 'Top 3',
  'Devdutt Padikkal': 'Opener / No. 3',
  'Rahul Tripathi': 'Top 3',
  'Rovman Powell': 'Finisher (5–7)',
  'Tim David': 'Finisher (5–7)',
  'Nitish Rana': 'No. 3–4',
  'Finn Allen': 'Opener',
  // Notable Overseas & Indian Pool
  'Will Jacks': 'Opener / No. 3',
  'Matthew Short': 'Opener',
  'Ben Duckett': 'Opener',
  'Jamie Smith': 'No. 4–5',
  'Jacob Bethell': 'No. 4–5',
  'Glenn Phillips': 'Middle Order',
  'Daryl Mitchell': 'Middle Order',
  'Mitchell Santner': 'No. 7–8',
  'Tim Seifert': 'Opener',
  'Rassie van der Dussen': 'Top 3',
  'Donovan Ferreira': 'Finisher (5–7)',
  'Dewald Brevis': 'Middle Order',
  'Josh Inglis': 'Opener / No. 3',
  'Alex Carey': 'Middle Order',
  'Ashton Turner': 'Finisher (5–7)',
  'Romario Shepherd': 'Finisher (6–8)',
  'Sherfane Rutherford': 'Finisher (5–7)',
  'Jason Holder': 'No. 7–8',
  'Kyle Mayers': 'Opener',
  'Brandon King': 'Opener',
  'Shai Hope': 'Top 3',
  'Johnson Charles': 'Opener',
  'Pathum Nissanka': 'Opener',
  'Charith Asalanka': 'Middle Order',
  'Kamindu Mendis': 'Middle Order',
  'Kusal Mendis': 'Opener / No. 3',
  'Ibrahim Zadran': 'Opener',
  'Paul Stirling': 'Opener',
  'Sikandar Raza': 'No. 5–6',
  'Mayank Agarwal': 'Opener',
  'Ajinkya Rahane': 'Opener / No. 3',
  'Manish Pandey': 'No. 3–4',
  'Priyansh Arya': 'Opener',
  'Vaibhav Suryavanshi': 'Opener',
  'Atharva Taide': 'Opener',
  'Narayan Jagadeesan': 'Opener',
  'Anuj Rawat': 'Opener / No. 3',
  'Swastik Chikara': 'Opener',
  'Sarfaraz Khan': 'Middle Order',
  'Nehal Wadhera': 'Middle Order',
  'Sameer Rizvi': 'Finisher (5–6)',
  'Abdul Samad': 'Finisher (5–7)',
  'Shahrukh Khan': 'Finisher (5–7)',
  'Abhinav Manohar': 'Finisher (5–7)',
  'Deepak Hooda': 'Middle Order',
  'Vijay Shankar': 'Middle Order',
  'Shahbaz Ahmed': 'No. 6–7',
};

function enrichPlayerTelemetry(p: AuctionPlayer): AuctionPlayer {
  const seed = hashSeed(p.name);
  const srMatch = p.statsSummary.match(/SR\s+(\d+(?:\.\d+)?)/i);
  const econMatch = p.statsSummary.match(/Econ\s+(\d+(?:\.\d+)?)/i);

  let strikeRate = srMatch ? Number(srMatch[1]) : undefined;
  let economy = econMatch ? Number(econMatch[1]) : undefined;

  if (strikeRate === undefined) {
    if (p.role === 'BAT' || p.role === 'WK') {
      strikeRate = Number((131 + (seed % 34) + ((seed % 9) * 0.1)).toFixed(1));
    } else if (p.role === 'AR') {
      strikeRate = Number((134 + (seed % 32) + ((seed % 7) * 0.1)).toFixed(1));
    } else {
      strikeRate = Number((98 + (seed % 26) + ((seed % 5) * 0.1)).toFixed(1));
    }
  }

  if (economy === undefined && (p.role === 'BOWL' || p.role === 'AR')) {
    economy = Number((7.2 + ((seed % 18) * 0.1)).toFixed(2));
  }

  let battingPosition = p.battingPosition ?? KNOWN_BATTING_POSITIONS[p.name];
  if (!battingPosition) {
    if (p.role === 'BAT') {
      battingPosition = seed % 3 === 0 ? 'Opener' : seed % 3 === 1 ? 'Top 3' : 'Middle Order';
    } else if (p.role === 'WK') {
      battingPosition = seed % 2 === 0 ? 'Opener / No. 3' : 'No. 4–5';
    } else if (p.role === 'AR') {
      battingPosition = seed % 2 === 0 ? 'Finisher (5–7)' : 'No. 6–7';
    } else {
      battingPosition = 'Lower Order';
    }
  }

  let roleTag = p.roleTag;
  if (!roleTag) {
    if (p.role === 'WK') {
      roleTag = /opener/i.test(battingPosition)
        ? strikeRate >= 150
          ? 'Explosive Opener WK'
          : 'Top-Order Keeper'
        : /finisher/i.test(battingPosition)
        ? 'Finisher Keeper'
        : strikeRate >= 150
        ? 'Explosive Keeper'
        : 'Anchor Keeper';
    } else if (p.role === 'BAT') {
      roleTag =
        battingPosition === 'Opener'
          ? 'Powerplay Opener'
          : /opener/i.test(battingPosition)
          ? 'Top-Order Batter'
          : /finisher/i.test(battingPosition)
          ? 'Middle-Order Finisher'
          : /top 3|no\. 3/i.test(battingPosition)
          ? strikeRate >= 145
            ? 'Dynamic Top-Order'
            : 'Top-Order Anchor'
          : strikeRate >= 150
          ? 'Middle-Over Enforcer'
          : 'Run Accumulator';
    } else if (p.role === 'AR') {
      roleTag =
        battingPosition === 'Opener'
          ? 'Opening All-Rounder'
          : /fast|medium/i.test(p.bowlingStyle)
          ? 'Pace All-Rounder'
          : 'Spin All-Rounder';
    } else {
      const isSpin = /spin|legbreak|offbreak|orthodox/i.test(p.bowlingStyle);
      roleTag = isSpin
        ? /wrist|legbreak/i.test(p.bowlingStyle)
          ? 'Wrist Spinner'
          : 'Control Spinner'
        : economy && economy <= 8.0
        ? 'Death & Powerplay Pacer'
        : 'Strike Fast Bowler';
    }
  }

  return {
    ...p,
    battingPosition,
    strikeRate,
    economy,
    roleTag,
  };
}

export function buildRetainedPlayersMap(): Record<FranchiseId, AuctionPlayer[]> {
  const result = {} as Record<FranchiseId, AuctionPlayer[]>;
  for (const fid of FRANCHISE_IDS) {
    const list = RETAINED_BY_FRANCHISE[fid];
    result[fid] = list.map((seed, idx) =>
      enrichPlayerTelemetry({
        id: `ret_${fid}_${idx + 1}`,
        name: seed.name,
        country: seed.country,
        isOverseas: seed.country !== 'India',
        role: seed.role,
        battingStyle: seed.bat,
        bowlingStyle: seed.bowl,
        age: seed.age,
        iplCaps: seed.caps,
        basePriceCr: roundCr(Math.min(2.0, Math.max(0.5, seed.price / 8))),
        setNumber: 0,
        setName: `Retained · ${fid}`,
        statsSummary: seed.stats,
        retainedBy: fid,
        retainedPriceCr: roundCr(seed.price),
      })
    );
  }
  return result;
}

export function buildMiniAuctionPool(): AuctionPlayer[] {
  const usedNames = new Set<string>();
  for (const fid of FRANCHISE_IDS) {
    for (const r of RETAINED_BY_FRANCHISE[fid]) {
      usedNames.add(r.name.toLowerCase());
    }
  }

  const players: AuctionPlayer[] = [];
  let namedIdx = 0;
  let overseasIdx = 0;
  let extraIndianIdx = 0;
  let genSeed = 1;

  const takeUniqueIndianName = (): string => {
    while (extraIndianIdx < EXTRA_INDIAN_STARS.length) {
      const candidate = EXTRA_INDIAN_STARS[extraIndianIdx++];
      if (!usedNames.has(candidate.toLowerCase())) {
        usedNames.add(candidate.toLowerCase());
        return candidate;
      }
    }
    while (true) {
      const first = INDIAN_FIRST[(genSeed * 7 + 3) % INDIAN_FIRST.length];
      const rawLast = INDIAN_LAST[(genSeed * 11 + 5) % INDIAN_LAST.length];
      const last = rawLast.charAt(0).toUpperCase() + rawLast.slice(1);
      genSeed++;
      const full = `${first} ${last}`;
      if (!usedNames.has(full.toLowerCase())) {
        usedNames.add(full.toLowerCase());
        return full;
      }
    }
  };

  const takeUniqueOverseas = (): { name: string; country: string } => {
    while (overseasIdx < OVERSEAS_POOL.length) {
      const candidate = OVERSEAS_POOL[overseasIdx++];
      if (!usedNames.has(candidate.name.toLowerCase())) {
        usedNames.add(candidate.name.toLowerCase());
        return candidate;
      }
    }
    const fallbackCountries = ['Australia', 'England', 'South Africa', 'New Zealand', 'West Indies'];
    const overseasFirst = ['Liam', 'Callum', 'Ethan', 'Noah', 'Oliver', 'Lachlan', 'Mitchell', 'Ben', 'Jordan', 'Kyle', 'Andre', 'Rohan', 'Tariq', 'Imran'];
    const overseasLast = ['Carter', 'Bennett', 'Hughes', 'Morgan', 'Payne', 'Turner', 'Vance', 'Walsh', 'Edwards', 'Brooks', 'Nortje', 'Coetzee', 'Khan'];
    while (true) {
      const f = overseasFirst[(genSeed * 5) % overseasFirst.length];
      const l = overseasLast[(genSeed * 9) % overseasLast.length];
      const c = fallbackCountries[genSeed % fallbackCountries.length];
      genSeed++;
      const full = `${f} ${l}`;
      if (!usedNames.has(full.toLowerCase())) {
        usedNames.add(full.toLowerCase());
        return { name: full, country: c };
      }
    }
  };

  for (const spec of MINI_SET_SPECS) {
    const targetOverseas = Math.round(spec.count * spec.overseasRate);
    let overseasAdded = 0;

    for (let i = 0; i < spec.count; i++) {
      if (namedIdx < NAMED_MINI_POOL.length && spec.setNumber <= 5) {
        const named = NAMED_MINI_POOL[namedIdx++];
        if (!usedNames.has(named.name.toLowerCase())) {
          usedNames.add(named.name.toLowerCase());
          players.push({
            id: `mini_${players.length + 1}`,
            name: named.name,
            country: named.country,
            isOverseas: named.country !== 'India',
            role: named.role,
            battingStyle: named.bat,
            bowlingStyle: named.bowl,
            age: named.age,
            iplCaps: named.caps,
            basePriceCr: named.base,
            setNumber: spec.setNumber,
            setName: spec.setName,
            statsSummary: named.stats,
          });
          if (named.country !== 'India') overseasAdded++;
          continue;
        }
      }

      const shouldBeOverseas = overseasAdded < targetOverseas && (i % 2 === 0 || spec.overseasRate >= 0.8);
      const role = spec.rolePool[(i + spec.setNumber) % spec.rolePool.length];
      const basePrice = spec.basePrices[i % spec.basePrices.length];
      const seedNum = spec.setNumber * 31 + i * 17 + players.length;

      if (shouldBeOverseas) {
        overseasAdded++;
        const ov = takeUniqueOverseas();
        players.push({
          id: `mini_${players.length + 1}`,
          name: ov.name,
          country: ov.country,
          isOverseas: true,
          role,
          battingStyle: seedNum % 3 === 0 ? 'LHB' : 'RHB',
          bowlingStyle: buildBowlingStyle(role, seedNum),
          age: 22 + (seedNum % 14),
          iplCaps: spec.capped ? 8 + (seedNum % 48) : seedNum % 6,
          basePriceCr: basePrice,
          setNumber: spec.setNumber,
          setName: spec.setName,
          statsSummary: buildStatsSummary(role, spec.capped, seedNum),
        });
      } else {
        const indianName = takeUniqueIndianName();
        players.push({
          id: `mini_${players.length + 1}`,
          name: indianName,
          country: 'India',
          isOverseas: false,
          role,
          battingStyle: seedNum % 4 === 0 ? 'LHB' : 'RHB',
          bowlingStyle: buildBowlingStyle(role, seedNum),
          age: 19 + (seedNum % 14),
          iplCaps: spec.capped ? 12 + (seedNum % 65) : seedNum % 9,
          basePriceCr: basePrice,
          setNumber: spec.setNumber,
          setName: spec.setName,
          statsSummary: buildStatsSummary(role, spec.capped, seedNum),
        });
      }
    }
  }

  return players.map(enrichPlayerTelemetry);
}

export function buildMegaAuctionPool(): AuctionPlayer[] {
  const retainedMap = buildRetainedPlayersMap();
  const miniPool = buildMiniAuctionPool();

  const releasedStars: AuctionPlayer[] = [];
  for (const fid of FRANCHISE_IDS) {
    for (const p of retainedMap[fid]) {
      releasedStars.push({
        ...p,
        id: `mega_star_${releasedStars.length + 1}`,
        formerFranchiseId: fid,
        retainedBy: undefined,
        retainedPriceCr: undefined,
        basePriceCr: 2.0,
        setNumber: 1,
        setName: 'Mega Marquee Icons',
      });
    }
  }

  // Distribute released stars across Sets 1-3 (Marquee Icons, Elite Indian Capped, Elite Overseas Capped)
  // and shift Mini Pool sets by +3 -> total 42 sets!
  const reorderedStars = releasedStars.map((p, idx) => {
    let setNumber = 1;
    let setName = 'Mega Marquee Icons — Set 1';
    if (idx >= 24 && idx < 52) {
      setNumber = 2;
      setName = 'Mega Elite Capped — Set 2';
    } else if (idx >= 52) {
      setNumber = 3;
      setName = 'Mega Retained Core — Set 3';
    }
    return {
      ...p,
      basePriceCr: idx < 24 ? 2.0 : idx < 52 ? 1.5 : 1.25,
      setNumber,
      setName,
    };
  });

  const shiftedMini = miniPool.map((p, idx) => ({
    ...p,
    id: `mega_pool_${idx + 1}`,
    setNumber: p.setNumber + 3,
  }));

  const usedNames = new Set<string>([
    ...reorderedStars.map((p) => p.name.toLowerCase()),
    ...shiftedMini.map((p) => p.name.toLowerCase()),
  ]);

  const extraMegaPlayers: AuctionPlayer[] = [];
  const roles: PlayerRole[] = ['BAT', 'BOWL', 'AR', 'WK'];
  const extraNeeded = MODE_CONFIG.mega.expectedPoolCount - (reorderedStars.length + shiftedMini.length);

  let seed = 500;
  while (extraMegaPlayers.length < extraNeeded) {
    const first = INDIAN_FIRST[(seed * 13 + 7) % INDIAN_FIRST.length];
    const rawLast = INDIAN_LAST[(seed * 17 + 11) % INDIAN_LAST.length];
    const last = rawLast.charAt(0).toUpperCase() + rawLast.slice(1);
    const full = `${first} ${last}`;
    seed++;
    if (usedNames.has(full.toLowerCase())) continue;
    usedNames.add(full.toLowerCase());

    const idx = extraMegaPlayers.length;
    const role = roles[idx % roles.length];
    const setNumber = idx < 36 ? 40 : idx < 72 ? 41 : 42;
    const setName =
      setNumber === 40
        ? 'Mega Domestic Emerging — Set 40'
        : setNumber === 41
        ? 'Mega Uncapped Pacers & Spinners — Set 41'
        : 'Mega Final Accelerated Pool — Set 42';

    extraMegaPlayers.push(
      enrichPlayerTelemetry({
        id: `mega_extra_${idx + 1}`,
        name: full,
        country: idx % 5 === 0 ? 'Australia' : idx % 7 === 0 ? 'England' : 'India',
        isOverseas: idx % 5 === 0 || idx % 7 === 0,
        role,
        battingStyle: idx % 3 === 0 ? 'LHB' : 'RHB',
        bowlingStyle: buildBowlingStyle(role, seed),
        age: 19 + (seed % 12),
        iplCaps: seed % 14,
        basePriceCr: idx % 4 === 0 ? 0.5 : 0.3,
        setNumber,
        setName,
        statsSummary: buildStatsSummary(role, false, seed),
      })
    );
  }

  return [...reorderedStars, ...shiftedMini, ...extraMegaPlayers];
}

interface LegendSeed {
  name: string;
  country: string;
  role: PlayerRole;
  bat: string;
  bowl: string;
  age: number;
  caps: number;
  base: number;
  setNumber: 1 | 2 | 3;
  formerFranchiseId: FranchiseId;
  battingPosition: string;
  roleTag: string;
  stats: string;
}

const IPL_LEGENDS_SEEDS: LegendSeed[] = [
  // Set 1: IPL Legends — Batting & WK Icons (20)
  { name: 'Sachin Tendulkar', country: 'India', role: 'BAT', bat: 'RHB', bowl: 'Right-arm legbreak', age: 40, caps: 78, base: 2.0, setNumber: 1, formerFranchiseId: 'MI', battingPosition: 'Opener', roleTag: 'Master Blaster Legend', stats: '2,334 IPL runs · Orange Cap 2010' },
  { name: 'MS Dhoni', country: 'India', role: 'WK', bat: 'RHB', bowl: 'Wicketkeeper', age: 43, caps: 264, base: 2.0, setNumber: 1, formerFranchiseId: 'CSK', battingPosition: 'Finisher (5–7)', roleTag: 'Captain Cool · Finisher', stats: '5,243 IPL runs · SR 137.5' },
  { name: 'AB de Villiers', country: 'South Africa', role: 'WK', bat: 'RHB', bowl: 'Wicketkeeper', age: 39, caps: 184, base: 2.0, setNumber: 1, formerFranchiseId: 'RCB', battingPosition: 'No. 3–4', roleTag: 'Mr. 360 Legend', stats: '5,162 IPL runs · SR 151.7' },
  { name: 'Chris Gayle', country: 'West Indies', role: 'BAT', bat: 'LHB', bowl: 'Right-arm offbreak', age: 42, caps: 142, base: 2.0, setNumber: 1, formerFranchiseId: 'RCB', battingPosition: 'Opener', roleTag: 'Universe Boss · Six Machine', stats: '4,965 IPL runs · SR 149.0' },
  { name: 'Suresh Raina', country: 'India', role: 'BAT', bat: 'LHB', bowl: 'Right-arm offbreak', age: 37, caps: 205, base: 2.0, setNumber: 1, formerFranchiseId: 'CSK', battingPosition: 'Top 3', roleTag: 'Mr. IPL Legend', stats: '5,528 IPL runs · SR 136.8' },
  { name: 'David Warner', country: 'Australia', role: 'BAT', bat: 'LHB', bowl: 'Right-arm legbreak', age: 38, caps: 184, base: 2.0, setNumber: 1, formerFranchiseId: 'SRH', battingPosition: 'Opener', roleTag: '3× Orange Cap Icon', stats: '6,565 IPL runs · SR 139.8' },
  { name: 'Shikhar Dhawan', country: 'India', role: 'BAT', bat: 'LHB', bowl: 'Right-arm offbreak', age: 39, caps: 222, base: 2.0, setNumber: 1, formerFranchiseId: 'PBKS', battingPosition: 'Opener', roleTag: 'Powerplay Legend', stats: '6,769 IPL runs · 2× 100s' },
  { name: 'Gautam Gambhir', country: 'India', role: 'BAT', bat: 'LHB', bowl: 'Right-arm legbreak', age: 40, caps: 154, base: 2.0, setNumber: 1, formerFranchiseId: 'KKR', battingPosition: 'Opener', roleTag: '2× Title-Winning Captain', stats: '4,217 IPL runs · SR 123.9' },
  { name: 'Virender Sehwag', country: 'India', role: 'BAT', bat: 'RHB', bowl: 'Right-arm offbreak', age: 41, caps: 104, base: 2.0, setNumber: 1, formerFranchiseId: 'DC', battingPosition: 'Opener', roleTag: 'Fearless Powerplay Icon', stats: '2,728 IPL runs · SR 155.4' },
  { name: 'Adam Gilchrist', country: 'Australia', role: 'WK', bat: 'LHB', bowl: 'Wicketkeeper', age: 41, caps: 80, base: 2.0, setNumber: 1, formerFranchiseId: 'PBKS', battingPosition: 'Opener', roleTag: 'Championship WK-Captain', stats: '2,069 IPL runs · SR 138.4' },
  { name: 'Brendon McCullum', country: 'New Zealand', role: 'WK', bat: 'RHB', bowl: 'Wicketkeeper', age: 40, caps: 109, base: 1.5, setNumber: 1, formerFranchiseId: 'KKR', battingPosition: 'Opener', roleTag: 'Explosive Opening Icon', stats: '2,880 IPL runs · SR 131.7' },
  { name: 'Matthew Hayden', country: 'Australia', role: 'BAT', bat: 'LHB', bowl: 'Right-arm medium', age: 40, caps: 32, base: 1.5, setNumber: 1, formerFranchiseId: 'CSK', battingPosition: 'Opener', roleTag: 'Orange Cap 2009 Legend', stats: '1,107 IPL runs · SR 137.5' },
  { name: 'Rahul Dravid', country: 'India', role: 'BAT', bat: 'RHB', bowl: 'Right-arm offbreak', age: 40, caps: 89, base: 1.5, setNumber: 1, formerFranchiseId: 'RR', battingPosition: 'Top 3', roleTag: 'The Wall · Tactician', stats: '2,174 IPL runs · Avg 28.2' },
  { name: 'Robin Uthappa', country: 'India', role: 'WK', bat: 'RHB', bowl: 'Wicketkeeper', age: 38, caps: 205, base: 1.5, setNumber: 1, formerFranchiseId: 'KKR', battingPosition: 'Opener / No. 3', roleTag: 'Orange Cap 2014 Winner', stats: '4,952 IPL runs · SR 130.4' },
  { name: 'Sourav Ganguly', country: 'India', role: 'BAT', bat: 'LHB', bowl: 'Right-arm medium', age: 40, caps: 59, base: 1.5, setNumber: 1, formerFranchiseId: 'KKR', battingPosition: 'Opener / No. 3', roleTag: 'Dada · Classic Captain', stats: '1,349 IPL runs · 10 wkts' },
  { name: 'Michael Hussey', country: 'Australia', role: 'BAT', bat: 'LHB', bowl: 'Right-arm medium', age: 40, caps: 59, base: 2.0, setNumber: 1, formerFranchiseId: 'CSK', battingPosition: 'Opener', roleTag: 'Mr. Cricket · Orange Cap', stats: '1,977 IPL runs · Avg 38.8' },
  { name: 'Shaun Marsh', country: 'Australia', role: 'BAT', bat: 'LHB', bowl: 'Right-arm offbreak', age: 40, caps: 71, base: 2.0, setNumber: 1, formerFranchiseId: 'PBKS', battingPosition: 'Opener', roleTag: '2008 Orange Cap Winner', stats: '2,477 IPL runs · Avg 40.0' },
  { name: 'Kumar Sangakkara', country: 'Sri Lanka', role: 'WK', bat: 'LHB', bowl: 'Wicketkeeper', age: 40, caps: 71, base: 1.5, setNumber: 1, formerFranchiseId: 'PBKS', battingPosition: 'Top 3', roleTag: 'Class WK-Captain Icon', stats: '1,687 IPL runs · 10× 50s' },
  { name: 'Ambati Rayudu', country: 'India', role: 'WK', bat: 'RHB', bowl: 'Wicketkeeper', age: 39, caps: 204, base: 1.5, setNumber: 1, formerFranchiseId: 'MI', battingPosition: 'Middle Order', roleTag: '6× IPL Champion', stats: '4,348 IPL runs · SR 127.5' },
  { name: 'Dinesh Karthik', country: 'India', role: 'WK', bat: 'RHB', bowl: 'Wicketkeeper', age: 39, caps: 257, base: 1.5, setNumber: 1, formerFranchiseId: 'RCB', battingPosition: 'Finisher (5–7)', roleTag: 'Finisher · WK Legend', stats: '4,842 IPL runs · SR 135.4' },

  // Set 2: IPL Legends — All-Rounders & Match-Winners (20)
  { name: 'Kieron Pollard', country: 'West Indies', role: 'AR', bat: 'RHB', bowl: 'Right-arm medium', age: 37, caps: 189, base: 2.0, setNumber: 2, formerFranchiseId: 'MI', battingPosition: 'Finisher (5–7)', roleTag: '5× Champion Finisher', stats: '3,412 runs · SR 147.3 · 69 wkts' },
  { name: 'Dwayne Bravo', country: 'West Indies', role: 'AR', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 40, caps: 161, base: 2.0, setNumber: 2, formerFranchiseId: 'CSK', battingPosition: 'Finisher (6–8)', roleTag: '2× Purple Cap Death Icon', stats: '183 IPL wkts · SR 129.6' },
  { name: 'Jacques Kallis', country: 'South Africa', role: 'AR', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 40, caps: 98, base: 2.0, setNumber: 2, formerFranchiseId: 'KKR', battingPosition: 'Top 3', roleTag: '2× Champion All-Rounder', stats: '2,427 runs · 65 wkts' },
  { name: 'Shane Watson', country: 'Australia', role: 'AR', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 40, caps: 145, base: 2.0, setNumber: 2, formerFranchiseId: 'RR', battingPosition: 'Opener', roleTag: '2× IPL MVP Icon', stats: '3,874 runs · 92 wkts' },
  { name: 'Yuvraj Singh', country: 'India', role: 'AR', bat: 'LHB', bowl: 'Slow left-arm orthodox', age: 40, caps: 132, base: 2.0, setNumber: 2, formerFranchiseId: 'SRH', battingPosition: 'Middle Order', roleTag: 'White-Ball Legend', stats: '2,750 runs · SR 129.7 · 36 wkts' },
  { name: 'Yusuf Pathan', country: 'India', role: 'AR', bat: 'RHB', bowl: 'Right-arm offbreak', age: 39, caps: 174, base: 1.5, setNumber: 2, formerFranchiseId: 'RR', battingPosition: 'Finisher (5–6)', roleTag: 'Power-Hitting Legend', stats: '3,204 runs · SR 142.9 · 42 wkts' },
  { name: 'Albie Morkel', country: 'South Africa', role: 'AR', bat: 'LHB', bowl: 'Right-arm fast-medium', age: 39, caps: 91, base: 1.5, setNumber: 2, formerFranchiseId: 'CSK', battingPosition: 'Finisher (6–7)', roleTag: 'Big-Hitting Seam AR', stats: '974 runs · SR 141.9 · 85 wkts' },
  { name: 'Irfan Pathan', country: 'India', role: 'AR', bat: 'LHB', bowl: 'Left-arm medium-fast', age: 39, caps: 103, base: 1.5, setNumber: 2, formerFranchiseId: 'PBKS', battingPosition: 'No. 6–7', roleTag: 'Swing All-Rounder Icon', stats: '1,139 runs · 80 wkts' },
  { name: 'Andrew Symonds', country: 'Australia', role: 'AR', bat: 'RHB', bowl: 'Right-arm offbreak', age: 38, caps: 39, base: 1.5, setNumber: 2, formerFranchiseId: 'SRH', battingPosition: 'Middle Order', roleTag: '2009 Title Hero', stats: '974 runs · SR 129.9 · 20 wkts' },
  { name: 'Shakib Al Hasan', country: 'Bangladesh', role: 'AR', bat: 'LHB', bowl: 'Slow left-arm orthodox', age: 37, caps: 71, base: 1.5, setNumber: 2, formerFranchiseId: 'KKR', battingPosition: 'Middle Order', roleTag: 'Spin All-Rounder Veteran', stats: '793 runs · 63 wkts · Econ 7.44' },
  { name: 'Angelo Mathews', country: 'Sri Lanka', role: 'AR', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 37, caps: 49, base: 1.5, setNumber: 2, formerFranchiseId: 'DC', battingPosition: 'No. 5–6', roleTag: 'Experienced Seam AR', stats: '724 runs · 27 wkts' },
  { name: 'JP Duminy', country: 'South Africa', role: 'AR', bat: 'LHB', bowl: 'Right-arm offbreak', age: 38, caps: 83, base: 1.5, setNumber: 2, formerFranchiseId: 'DC', battingPosition: 'Middle Order', roleTag: 'Left-Hand Anchor AR', stats: '2,029 runs · SR 124.0 · 23 wkts' },
  { name: 'Moises Henriques', country: 'Australia', role: 'AR', bat: 'RHB', bowl: 'Right-arm medium', age: 37, caps: 62, base: 1.5, setNumber: 2, formerFranchiseId: 'SRH', battingPosition: 'No. 4–5', roleTag: '2016 Champion Seam AR', stats: '1,000 runs · 42 wkts' },
  { name: 'Shaun Pollock', country: 'South Africa', role: 'AR', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 38, caps: 13, base: 1.5, setNumber: 2, formerFranchiseId: 'MI', battingPosition: 'No. 6–7', roleTag: 'Original MI Bowling AR', stats: '147 runs · 11 wkts · Econ 6.54' },
  { name: 'Daniel Vettori', country: 'New Zealand', role: 'AR', bat: 'LHB', bowl: 'Slow left-arm orthodox', age: 40, caps: 34, base: 1.5, setNumber: 2, formerFranchiseId: 'RCB', battingPosition: 'No. 7', roleTag: '2011 Finalist Captain', stats: '28 IPL wkts · Econ 6.78' },
  { name: 'James Faulkner', country: 'Australia', role: 'AR', bat: 'RHB', bowl: 'Left-arm fast-medium', age: 36, caps: 60, base: 1.5, setNumber: 2, formerFranchiseId: 'RR', battingPosition: 'Finisher (6–8)', roleTag: 'Death-Overs Seam AR', stats: '59 wkts · 527 runs · SR 135.4' },
  { name: 'Chris Morris', country: 'South Africa', role: 'AR', bat: 'RHB', bowl: 'Right-arm fast', age: 37, caps: 81, base: 1.5, setNumber: 2, formerFranchiseId: 'RR', battingPosition: 'Finisher (6–7)', roleTag: 'Explosive Pace All-Rounder', stats: '95 IPL wkts · SR 155.3' },
  { name: 'Ben Cutting', country: 'Australia', role: 'AR', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 37, caps: 21, base: 1.0, setNumber: 2, formerFranchiseId: 'SRH', battingPosition: 'Finisher (6–7)', roleTag: '2016 IPL Final MVP', stats: '238 runs · SR 168.8 · 10 wkts' },
  { name: 'Rajat Bhatia', country: 'India', role: 'AR', bat: 'RHB', bowl: 'Right-arm medium', age: 40, caps: 95, base: 1.0, setNumber: 2, formerFranchiseId: 'KKR', battingPosition: 'No. 6–7', roleTag: '2× Champion Utility AR', stats: '71 IPL wkts · Econ 7.42' },
  { name: 'Stuart Binny', country: 'India', role: 'AR', bat: 'RHB', bowl: 'Right-arm medium', age: 38, caps: 95, base: 1.0, setNumber: 2, formerFranchiseId: 'RR', battingPosition: 'Finisher (6–7)', roleTag: 'Seam All-Rounder Veteran', stats: '880 runs · SR 128.8 · 22 wkts' },

  // Set 3: IPL Legends — Pace & Spin Greats (20)
  { name: 'Lasith Malinga', country: 'Sri Lanka', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast', age: 40, caps: 122, base: 2.0, setNumber: 3, formerFranchiseId: 'MI', battingPosition: 'Lower Order', roleTag: 'Slinga · Death Yorker King', stats: '170 IPL wkts · Econ 7.14' },
  { name: 'Shane Warne', country: 'Australia', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm legbreak', age: 42, caps: 55, base: 2.0, setNumber: 3, formerFranchiseId: 'RR', battingPosition: 'Lower Order', roleTag: '2008 Champion Captain', stats: '57 IPL wkts · Econ 7.27' },
  { name: 'Dale Steyn', country: 'South Africa', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast', age: 40, caps: 95, base: 2.0, setNumber: 3, formerFranchiseId: 'RCB', battingPosition: 'Lower Order', roleTag: 'Steyn Gun · Express Pace', stats: '97 IPL wkts · Econ 6.91' },
  { name: 'Zaheer Khan', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Left-arm fast-medium', age: 40, caps: 100, base: 2.0, setNumber: 3, formerFranchiseId: 'RCB', battingPosition: 'Lower Order', roleTag: 'Left-Arm Swing Icon', stats: '102 IPL wkts · Econ 7.59' },
  { name: 'Anil Kumble', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm legbreak', age: 40, caps: 42, base: 2.0, setNumber: 3, formerFranchiseId: 'RCB', battingPosition: 'Lower Order', roleTag: 'Jumbo · Control Leg-Spin', stats: '45 IPL wkts · Econ 6.58' },
  { name: 'Harbhajan Singh', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm offbreak', age: 40, caps: 163, base: 2.0, setNumber: 3, formerFranchiseId: 'MI', battingPosition: 'Lower Order', roleTag: 'Turbanator · Off-Spin', stats: '150 IPL wkts · Econ 7.08' },
  { name: 'Ravichandran Ashwin', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm offbreak', age: 39, caps: 212, base: 2.0, setNumber: 3, formerFranchiseId: 'RR', battingPosition: 'Lower Order', roleTag: 'Carrom-Ball Tactician', stats: '180 IPL wkts · Econ 7.12' },
  { name: 'Muttiah Muralitharan', country: 'Sri Lanka', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm offbreak', age: 42, caps: 66, base: 2.0, setNumber: 3, formerFranchiseId: 'CSK', battingPosition: 'Lower Order', roleTag: 'Spin Wizard Legend', stats: '63 IPL wkts · Econ 6.68' },
  { name: 'Brett Lee', country: 'Australia', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast', age: 40, caps: 38, base: 1.5, setNumber: 3, formerFranchiseId: 'KKR', battingPosition: 'Lower Order', roleTag: '150 km/h Express Icon', stats: '25 IPL wkts · Econ 7.52' },
  { name: 'Mitchell Johnson', country: 'Australia', role: 'BOWL', bat: 'LHB', bowl: 'Left-arm fast', age: 39, caps: 54, base: 1.5, setNumber: 3, formerFranchiseId: 'MI', battingPosition: 'Lower Order', roleTag: '2013 & 2017 Title Hero', stats: '61 IPL wkts · Econ 8.28' },
  { name: 'Morne Morkel', country: 'South Africa', role: 'BOWL', bat: 'LHB', bowl: 'Right-arm fast', age: 39, caps: 70, base: 1.5, setNumber: 3, formerFranchiseId: 'KKR', battingPosition: 'Lower Order', roleTag: 'Purple Cap 2012 Pacer', stats: '77 IPL wkts · Econ 7.77' },
  { name: 'Ashish Nehra', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Left-arm fast-medium', age: 39, caps: 88, base: 1.5, setNumber: 3, formerFranchiseId: 'SRH', battingPosition: 'Lower Order', roleTag: '2016 Title Seam Leader', stats: '106 IPL wkts · Econ 7.85' },
  { name: 'Imran Tahir', country: 'South Africa', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm legbreak', age: 41, caps: 59, base: 1.5, setNumber: 3, formerFranchiseId: 'CSK', battingPosition: 'Lower Order', roleTag: 'Purple Cap 2019 Leg-Spin', stats: '82 IPL wkts · Econ 7.76' },
  { name: 'Pragyan Ojha', country: 'India', role: 'BOWL', bat: 'LHB', bowl: 'Slow left-arm orthodox', age: 38, caps: 92, base: 1.5, setNumber: 3, formerFranchiseId: 'MI', battingPosition: 'Lower Order', roleTag: 'Purple Cap 2010 Left-Arm Spin', stats: '89 IPL wkts · Econ 7.36' },
  { name: 'RP Singh', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Left-arm fast-medium', age: 39, caps: 82, base: 1.5, setNumber: 3, formerFranchiseId: 'SRH', battingPosition: 'Lower Order', roleTag: 'Purple Cap 2009 Swing Ace', stats: '90 IPL wkts · Econ 7.90' },
  { name: 'Praveen Kumar', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm medium', age: 38, caps: 119, base: 1.5, setNumber: 3, formerFranchiseId: 'PBKS', battingPosition: 'Lower Order', roleTag: 'Powerplay Swing Maestro', stats: '90 IPL wkts · Econ 7.73' },
  { name: 'Lakshmipathy Balaji', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 40, caps: 73, base: 1.5, setNumber: 3, formerFranchiseId: 'CSK', battingPosition: 'Lower Order', roleTag: '2008 Hat-Trick Legend', stats: '76 IPL wkts · Econ 8.05' },
  { name: 'Doug Bollinger', country: 'Australia', role: 'BOWL', bat: 'LHB', bowl: 'Left-arm fast-medium', age: 40, caps: 27, base: 1.5, setNumber: 3, formerFranchiseId: 'CSK', battingPosition: 'Lower Order', roleTag: '2× CSK Champion Pacer', stats: '37 IPL wkts · Econ 7.21' },
  { name: 'Munaf Patel', country: 'India', role: 'BOWL', bat: 'RHB', bowl: 'Right-arm fast-medium', age: 40, caps: 63, base: 1.0, setNumber: 3, formerFranchiseId: 'MI', battingPosition: 'Lower Order', roleTag: '2013 Title Seam Bowler', stats: '74 IPL wkts · Econ 7.52' },
  { name: 'Sohail Tanvir', country: 'Pakistan', role: 'BOWL', bat: 'LHB', bowl: 'Left-arm medium-fast', age: 40, caps: 11, base: 1.5, setNumber: 3, formerFranchiseId: 'RR', battingPosition: 'Lower Order', roleTag: '2008 Purple Cap Pioneer', stats: '22 IPL wkts · Econ 6.46' },
];

export function buildMegaLegendsPool(): AuctionPlayer[] {
  const legendSetNames: Record<1 | 2 | 3, string> = {
    1: 'IPL Legends: Batting & WK Icons',
    2: 'IPL Legends: All-Rounders & Captains',
    3: 'IPL Legends: Pace & Spin Greats',
  };

  const legendPlayers: AuctionPlayer[] = IPL_LEGENDS_SEEDS.map((l, idx) =>
    enrichPlayerTelemetry({
      id: `legend_${idx + 1}`,
      name: l.name,
      country: l.country,
      isOverseas: l.country !== 'India',
      role: l.role,
      battingStyle: l.bat,
      bowlingStyle: l.bowl,
      age: l.age,
      iplCaps: l.caps,
      basePriceCr: l.base,
      setNumber: l.setNumber,
      setName: legendSetNames[l.setNumber],
      statsSummary: l.stats,
      battingPosition: l.battingPosition,
      roleTag: l.roleTag,
      formerFranchiseId: l.formerFranchiseId,
    })
  );

  const legendNames = new Set(legendPlayers.map((p) => p.name.toLowerCase()));
  const megaPool = buildMegaAuctionPool();
  const usedNames = new Set<string>(legendNames);

  // Shift Mega sets by +3 (Sets 4..45) and guarantee zero name collisions
  const shiftedMega: AuctionPlayer[] = megaPool.map((p, idx) => {
    let resolvedName = p.name;
    if (usedNames.has(resolvedName.toLowerCase())) {
      let extraSeed = 900 + idx;
      while (true) {
        const first = INDIAN_FIRST[(extraSeed * 7) % INDIAN_FIRST.length];
        const rawLast = INDIAN_LAST[(extraSeed * 13) % INDIAN_LAST.length];
        const candidate = `${first} ${rawLast.charAt(0).toUpperCase() + rawLast.slice(1)}`;
        extraSeed++;
        if (!usedNames.has(candidate.toLowerCase())) {
          resolvedName = candidate;
          break;
        }
      }
    }
    usedNames.add(resolvedName.toLowerCase());
    return {
      ...p,
      id: `mega_leg_${idx + 1}`,
      name: resolvedName,
      setNumber: p.setNumber + 3,
    };
  });

  return [...legendPlayers, ...shiftedMega];
}

export function getPoolForMode(mode: AuctionMode): AuctionPlayer[] {
  if (mode === 'mini_2027') return buildMiniAuctionPool();
  if (mode === 'mega_legends') return buildMegaLegendsPool();
  return buildMegaAuctionPool();
}
