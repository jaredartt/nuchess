export const MAXPLY=15;
export const END=new Set();
export const BRANCH={
 '':['exd4','Nxd4','d6','Nf6','d5','Bd6','Qe7','f6'],
 'exd4 Nxd4':['Bc5','Nf6','Qh4','Qf6','Bb4+','Nxd4','d6','g6','Be7','Nge7','d5','Qe7'],
 'exd4 Nxd4 Bc5 Nb3':['Bb6','Bb4+'],
 'exd4 Nxd4 Bc5 Nb3 Bb6 Qe2':['a5','Nf6','d6','Nge7'],
 'exd4 Nxd4 Nf6 Nc3':['Bb4','Bc5','d6','Nxe4'],
 'exd4 Nxd4 Qh4 Nc3':['Bb4','Bc5'],
};
export const HINT={
 'exd4':'Nxd4',
};
