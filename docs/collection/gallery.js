"use strict";
const projects=[
  ["AgentJetty","Model evaluation","模型评测与发布",
    "Can a better average hide a broken answer? Turn a failed request into a regression test, compare candidates and inspect the release gate.",
    "平均分更高就能上线吗？收集一个失败请求，转成回归测试，对比候选方案，查看哪些变化会拦下发布。"],
  ["DataGlint","Data analysis","可追溯数据分析",
    "Every task improved, yet the total fell. Change the workload mix, then click through the chart to the records behind every number.",
    "各类任务通过率都提高了，为什么总体反而下降？拖动任务占比，点击图表一路查回原始记录。"],
  ["Citewake","Evidence review","引文核查",
    "A model quoted last season’s ferry schedule. Locate the original passage, check the current edition and find the claims that need a second look.",
    "模型准确引用了上一季的时刻表。定位原文，比较版本，把已失效和需要复核的回答找出来。"],
  ["RecallMint","Active recall","主动回忆与复习",
    "Answer before you reveal the source. Find the things you were certain about and still got wrong. Pause questions when their source changes.",
    "先作答，再揭晓原文。优先练习自信答错的题，资料变更后暂停引文失效的卡片。"],
  ["Hunkloom","AI code review","AI 代码审查",
    "A refund condition changed at exactly 24 hours. See how a context budget affects the patch, caller and boundary test sent to a reviewer.",
    "退款规则在恰好 24 小时时发生变化。调整上下文预算，查看哪些改动、调用方和边界测试会交给审查模型。"]
];
const el=id=>document.getElementById(id);
let lang=location.hash.startsWith("#zh")||(!location.hash&&navigator.language.startsWith("zh"))?"zh":"en";
let current=Math.max(0,projects.findIndex(([name])=>location.hash.split("/")[1]===name.toLowerCase()));
const page=name=>"https://cybom.github.io/"+name+"/#"+lang;
function populate(){
  const zh=lang==="zh";
  document.documentElement.lang=zh?"zh-CN":"en";
  document.title=zh?"cybom / 五款 AI 开源工具":"cybom / Five open-source AI tools";
  document.querySelectorAll("[data-en]").forEach(node=>{node.textContent=node.dataset[lang]});
  document.querySelectorAll("[data-go]").forEach(node=>{node.href=page(node.dataset.go);node.target="_blank";node.rel="noreferrer"});
  el("notebook").href="ferry-"+lang+".json";
  el("lang").textContent=zh?"EN":"中文";
  el("products").replaceChildren();
  projects.forEach(([name,en,cn],index)=>{
    const btn=document.createElement("button");
    btn.type="button";
    btn.setAttribute("aria-pressed",String(index===current));
    for(const [tag,value] of [["span","0"+(index+1)],["b",name],["small",zh?cn:en]]){
      const part=document.createElement(tag);part.textContent=value;btn.append(part);
    }
    btn.addEventListener("click",()=>pick(index));
    el("products").append(btn);
  });
  show();
}
function show(){
  const [name,en,cn,story,storyZh]=projects[current],slug=name.toLowerCase();
  const repo="https://github.com/cybom/"+slug,zh=lang==="zh";
  el("project").textContent=name;
  el("category").textContent=zh?cn:en;
  el("pitch").textContent=zh?storyZh:story;
  el("repo").href=repo;el("check").href=repo+"/actions";
  el("guide").href=repo+(zh?"/blob/main/README.zh-CN.md":"#readme");
  el("demo").href=el("preview").href=page(slug);
  el("screen").alt=name+(zh?" 工作区预览":" workspace preview");
  el("screen").src="https://cybom.github.io/"+slug+"/workspace.png";
  el("feature").dataset.project=slug;
  [...el("products").children].forEach((node,i)=>node.setAttribute("aria-pressed",String(i===current)));
}
function remember(){
  try{history.replaceState(null,"","#"+lang+"/"+projects[current][0].toLowerCase())}catch{}
}
function pick(index){current=index;show();remember()}
el("lang").addEventListener("click",()=>{lang=lang==="zh"?"en":"zh";populate();remember()});
populate();
