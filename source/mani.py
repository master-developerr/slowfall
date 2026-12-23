import json,os,sys
A='/home/claude/slowfall/site/assets/rock/';m={'bytes':{}}
for v in sys.argv[1:]:
    src=v if v!='desk' or os.path.exists(A+'desk.json') else 'test'
    j=json.load(open(A+src+'.json'));m[v]={**j,'gap':5.0,'aspect':{'desk':16/9,'port':1440/2700,'test':16/9}[src],'lo':os.path.exists(A+v+'-floor-a-lo.jpg')}
for f in os.listdir(A):
    if f.split('.')[-1] in('jpg','webp','glb'):m['bytes'][f]=os.path.getsize(A+f)
json.dump(m,open(A+'manifest.json','w'));print(m)
