cd /home/claude/slowfall/npm; T=../work/tmp; M=../work/master/astronaut-seated.glb
npx gltf-transform webp $M $T/1.glb --quality 86 >/dev/null; npx gltf-transform meshopt $T/1.glb ../site/assets/astronaut.glb >/dev/null
npx gltf-transform resize $M $T/1.glb --width 1024 --height 1024 >/dev/null; npx gltf-transform weld $T/1.glb $T/2.glb >/dev/null; npx gltf-transform simplify $T/2.glb $T/3.glb --ratio .42 --error .002 >/dev/null; npx gltf-transform webp $T/3.glb $T/4.glb --quality 82 >/dev/null; npx gltf-transform meshopt $T/4.glb ../site/assets/mobile/astronaut.glb >/dev/null
