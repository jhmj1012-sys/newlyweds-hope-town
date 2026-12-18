
'use strict';

const $ = id => document.getElementById(id);
const comma = n => Math.round(n).toLocaleString('ko-KR');
const won = n => comma(n*10000)+'원';
const man = n => n===0 ? '0원' : comma(n)+'만 원';
const monthsOf = date => /^\d{4}-(0[1-9]|1[0-2])$/.test(date)
    ? Number(date.slice(0,4))*12 + Number(date.slice(5))-1 : NaN;
const asMonth = n => Math.floor(n/12)+'-'+String(n%12+1).padStart(2,'0');
const readMoney = id => {
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test($(id).value)) return NaN;
    const v = $(id).value.replaceAll(',','');
    return /^\d+$/.test(v) ? Number(v) : NaN;
};
const readRate = id => $(id).value === '' ? NaN : Number($(id).value);
const form = $('calcForm');
let selectedLTV, currentCase, result;
const joinText = {
    choice:'일반 주담대와 모기지의 이자·정산금이 같아지는 매도가를 먼저 보여 드려요.',
    required:'대출 비율별 자기자금과 월 상환액을 먼저 비교합니다. 대출 금액을 비우면 30%부터 비교해요.',
    unknown:'공고에서 ‘의무가입’과 주택형별 예외를 확인하세요. 두 분석을 모두 볼 수 있어요.'
};

function showFieldError(id, msg) {
    clearFieldErrors();
    const el = $(id);
    if (id==='basis') $('extraBasis').open = true;
    el.setAttribute('aria-invalid','true');
    el.classList.add('is-invalid');
    const hint = document.createElement('div');
    hint.className = 'field-error';
    hint.setAttribute('role','alert');
    hint.textContent = msg;
    (el.closest('.input-group') || el).after(hint);
    el.focus({preventScroll:true});
    el.scrollIntoView({block:'center'});
}
function clearFieldErrors() {
    form.querySelectorAll('.field-error').forEach(el => el.remove());
    form.querySelectorAll('.is-invalid').forEach(el => {
        el.classList.remove('is-invalid');
        el.removeAttribute('aria-invalid');
    });
}

function briefAmount(n) {
    if (!Number.isFinite(n) || n<=0) return '';
    const a = Math.floor(n/10000), b = n%10000;
    return (a ? a+'억 ' : '') + (b ? comma(b)+'만 ' : '') + '원';
}

function refresh() {
    clearFieldErrors();
    result = null;
    $('resultBox').hidden = true;
    $('copyLink').hidden = true;
    $('copyStatus').textContent = '';
    $('joinHelp').textContent = joinText[form.elements.join.value];
    const price=readMoney('purchasePrice'), sell=readMoney('sellPrice'), loan=readMoney('loanAmount');
    for(const id of ['purchasePrice','sellPrice','loanAmount']) $('text-'+id).textContent = briefAmount(readMoney(id));
    $('ltvDisplay').textContent = price>0 && loan>0 ? '실제 LTV '+(100*loan/price).toFixed(1)+'%':'LTV 미입력';
    $('limitWarning').style.display = loan > Mortgage.amountAt(price,70) ? 'inline-block':'none';
    for(const btn of form.querySelectorAll('[data-rate],[data-ltv]')) {
        const on = btn.dataset.rate ? Number(btn.dataset.rate)===readRate('hopeRate') : Number(btn.dataset.ltv)===selectedLTV;
        btn.classList.toggle('active',on);
        btn.setAttribute('aria-pressed',on);
    }
    const months = monthsOf($('endDate').value)-monthsOf($('startDate').value);
    $('durationBadge').textContent = months>0 ? Math.floor(months/12)+'년 '+months%12+'개월' : '기간 확인';
    $('cagrDisplay').textContent = months>=12 && price>0 && sell>0
        ? '연평균 상승률 '+(100*((sell/price)**(12/months)-1)).toFixed(2)+'%' : '';
}

function chooseLTV(step) {
    const price = readMoney('purchasePrice');
    if (!(price>=10)) return showFieldError('purchasePrice','먼저 분양가를 입력하세요.');
    selectedLTV = step;
    $('loanAmount').value = comma(Mortgage.amountAt(price,step));
    refresh();
}

function calculate(view, scroll=true) {
    refresh();
    const start = $('startDate').value, end = $('endDate').value;
    const join = form.elements.join.value;
    if (!Number.isFinite(monthsOf(start))) return showFieldError('startDate','대출 실행 월을 입력하세요.');
    if (join==='required' && !$('loanAmount').value && readMoney('purchasePrice')>=10) chooseLTV(30);
    const input = {
        price:readMoney('purchasePrice'), loan:readMoney('loanAmount'),
        rate:readRate('hopeRate'), term:Number($('termOptions').value), kids:Number($('kids').value),
        sell:readMoney('sellPrice'), months:monthsOf(end)-monthsOf(start),
        basis:$('basis').value ? readMoney('basis') : null,
        normal:$('normalRate').value || $('normalRate').validity.badInput ? readRate('normalRate') : null
    };
    const problem = Mortgage.validate(input);
    if (problem) return showFieldError(...problem);
    result = {input, join, start, end, data:Mortgage.evaluateLoan(input)};
    $('resultBox').hidden=false;
    display(view || (join==='required' || input.normal===null ? 'ltv' : 'compare'));
    if (scroll) {
        $('resultBox').focus({preventScroll:true});
        $('resultBox').scrollIntoView({block:'start', behavior:'instant'});
    }
}

function table(headers, rows) {
    return `<div class="matrix"><table><thead><tr>${headers.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead>
        <tbody>${rows.map(([label,...values])=>`<tr><th scope="row">${label}</th>${values.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}

function settlement(input, data) {
    const base = input.basis ?? input.sell;
    return `<div class="explain"><h3>정산금은 어떻게 계산했나요?</h3>
        <p>${input.basis===null ? '매도가' : '별도 기준가'} ${man(base)} − 분양가 ${man(input.price)} = ${man(base-input.price)}</p>
        <p>${base>input.price ? man(base-input.price)+' × '+data.share+'% = <b>'+man(data.fee)+'</b>' : '양의 차익이 없어 정산금은 0원입니다.'}</p>
        <p>정산표 적용 LTV ${data.bracket}% · 자녀 ${input.kids===2?'2명 이상':input.kids+'명'} · 만 ${Math.floor(input.months/12)}년</p>
        <a href="table.html">정산표 확인</a> · <a href="settlement-examples.html">계산 예시</a></div>`;
}

function compare(input,d) {
    if (!d.normal) return `<p class="explain">일반 주담대 금리를 입력하면 손익분기점과 두 대출의 비용을 비교할 수 있습니다. <a href="#normalRate">금리 입력하기</a></p>${settlement(input,d)}`;
    const diff = d.normal.payment - d.hope.payment;
    const reason = input.basis!==null ? '별도 정산 기준가를 고정했으므로 매도가만 바꿔도 비용 차이가 달라지지 않습니다.'
        : d.savings===0 ? '두 대출의 이자가 같아 정산금이 없으면 비용이 같습니다.' : '일반 주담대 이자가 더 적어 매도가에 따른 역전이 없습니다.';
    const higher = d.delta>0 ? '모기지' : '일반 주담대';
    const headline = Math.abs(d.delta)<1e-8 ? '두 대출 비용이 같아요' : Math.abs(d.delta)<0.5 ? '비용 차이 1만 원 미만' : higher+' 비용이 '+man(Math.abs(d.delta))+' 적어요';
    return `<div class="outcome"><span>${briefAmount(input.sell)}에 매도할 때 · 이자와 정산금 합계 비교</span>
        <h2>${headline}</h2>
        ${d.threshold ? `<div>손익분기 매도가 <b>약 ${briefAmount(Math.round(d.threshold))}</b></div>
            <p>이 가격보다 낮으면 모기지, 높으면 일반 주담대의 비용이 더 적습니다. 매도가로 정산하는 경우에 한합니다.</p>`
            : `<p>${reason}</p>`}</div>
        ${table(['항목','모기지 '+input.term+'년','일반 30년'],[
            ['첫해 월 납부',won(d.hope.first),won(d.normal.first)],
            ['2년 차부터 월 납부',won(d.hope.payment),won(d.normal.payment)],
            ['누적 이자',man(d.hope.interest),man(d.normal.interest)],
            ['정산금',man(d.fee),'없음'],
            ['비용 합계',man(d.hope.interest+d.fee),man(d.normal.interest)],
            ['시세차익 − 비용',man(d.gain-d.hope.interest-d.fee),man(d.gain-d.normal.interest)]
        ])}
        <p class="calc-note">2년 차부터 모기지 월 납부액이 ${won(Math.abs(diff))} ${diff>=0?'적습니다':'많습니다'}. 원금 상환분도 포함하므로 이자 절감액과 다릅니다.</p>
        ${d.threshold ? `<details class="explain"><summary>손익분기점 계산 과정</summary>
        <p>분양가 ${man(input.price)} + 이자 차이 약 ${man(d.savings)} ÷ 정산 비율 ${d.share}%</p>
        <p>이자를 아낀 만큼 기금에 정산하는 지점입니다. 계산은 반올림 전 금액을 사용합니다.</p><a href="breakeven.html">손익분기점 해설</a></details>`:''}
        ${settlement(input,d)}`;
}

function byRatio(input) {
    const rows = Mortgage.scenarios(input);
    const first=rows[0], last=rows.at(-1);
    return `<div class="outcome"><span>${input.term}년 만기 · 30% 신청 대비 70% 신청</span>
        <h2>필요 자기자금 ${briefAmount(last.loan-first.loan) || "0원"} 감소</h2>
        <p>2년 차부터 월 ${won(last.hope.payment-first.hope.payment)} 더 냅니다. 누적 이자는 ${man(last.hope.interest-first.hope.interest)} 늘고, 예상 정산금은 ${last.fee===first.fee ? "같습니다" : man(last.fee-first.fee)+" 늘어납니다"}.</p></div>
        <p class="calc-note">필요 자기자금은 분양가에서 대출금을 뺀 금액입니다. 이미 낸 계약금·중도금과 별도 비용을 반영한 입주 잔금은 다릅니다.</p>
        ${rows.map(r=>`<div class="ratio-row ${r.loan===input.loan?'picked':''}">
            <div><strong>${r.steps.join('·')}% 신청</strong> 대출 ${briefAmount(r.loan)} ${r.loan===input.loan?'· 입력값':''}</div>
            <p>실제 ${r.ltv.toFixed(1)}% · 정산표 LTV ${r.bracket}% · 정산율 ${r.share}%</p>
            <dl>${[['자기자금',briefAmount(input.price-r.loan)],['2년 차 월 납부',won(r.hope.payment)],['누적 이자',man(r.hope.interest)],['정산금',man(r.fee)]].map(([k,v])=>`<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
            <button type="button" data-use="${r.steps[0]}">이 금액으로 상세 비교</button></div>`).join('')}
        <p class="calc-note">4억 원 한도로 대출액이 같으면 한 줄로 묶습니다. 일반 주담대 금리와 자기자금 운용 수익은 이 비교에 쓰지 않습니다.</p>
        <a href="ltv-strategy.html">대출 비율을 정할 때 볼 것</a>`;
}

function display(view) {
    const {input,join,data} = result;
    result.view=view;
    const ltv = view==='ltv';
    const offStep = ![30,40,50,60,70].some(v=>Mortgage.amountAt(input.price,v)===input.loan);
    for(const btn of document.querySelectorAll('[data-view]')) btn.setAttribute('aria-pressed',btn.dataset.view===view);
    const sample = Mortgage.cases[currentCase];
    $('copyLink').hidden=true;
    $('copyStatus').textContent='';
    $('caseInfo').innerHTML = sample ? `<a href="${sample.article}.html#${currentCase==='home'?'example':currentCase}">← ${sample.title} 예시 보기</a>` : '';
    const a = Mortgage.loanPlan(input.loan,input.rate,20,input.months,12);
    const b = Mortgage.loanPlan(input.loan,input.rate,30,input.months,12);
    const terms = input.months>240 ? '<p>20년 만기와 비교하려면 보유 기간을 20년 이내로 줄여 주세요.</p>' :
        table(['모기지 만기','20년','30년'],[
            ['2년 차 월 납부',won(a.payment),won(b.payment)],
            ['누적 이자',man(a.interest),man(b.interest)],
            ['남은 원금',man(a.balance),man(b.balance)]
        ])+`<p>20년 만기는 2년 차부터 매월 ${won(a.payment-b.payment)} 더 갚습니다. 선택한 기간의 이자 차이는 ${man(b.interest-a.interest)}, 남은 원금 차이는 ${man(b.balance-a.balance)}입니다. 차액은 반올림 전에 계산합니다.</p>`;
    $('report').innerHTML = `<p class="calc-note">${input.months}개월 보유 · 연 ${input.rate}% · ${briefAmount(input.loan)} 대출${input.basis!==null?' · 별도 기준가 '+man(input.basis):''}</p>
        ${input.months<=36 ? '<p class="notice">초기 매도 가정입니다. 조기상환 가능 시점과 전매·거주의무는 공고 및 약정에서 확인하세요.</p>':''}
        ${offStep ? '<p class="notice">입력한 금액은 표준 신청 비율과 다릅니다. 중간 비율로 추정한 값이며 신청 가능 금액은 은행에서 확인하세요.</p>':''}
        ${join!=='choice' && !ltv ? `<p class="notice">${join==='required'?'의무가입 조건입니다. 일반 주담대만 이용하는 경우는 가상 비교입니다.':'공고에서 의무가입 여부를 확인하세요. 일반 주담대만 이용할 수 있다고 가정한 비교입니다.'}</p>`:''}
        ${ltv ? byRatio(input) : compare(input,data)}
        <details class="explain" ${currentCase==='term'?'open':''}><summary>20년과 30년 만기 비교</summary>${terms}
            <a href="term-20-vs-30.html">만기별 상환 방식</a></details>
        <p class="calc-note">${input.months===input.term*12 ? '만기 시점은 은행의 정산 기준가를 확인하세요. ':''}세금·거래비용·투자 수익은 제외합니다. 매도 가능 시기와 실제 정산 조건은 공고와 은행 약정에 따릅니다.</p>`;
}

function restore(q) {
    const key = q.get('case');
    const example = Object.hasOwn(Mortgage.cases,key) ? Mortgage.cases[key] : null;
    if (!example && !q.has('price')) return;
    const params = example ? new URLSearchParams(example) : q;
    const invalid = () => showFieldError('purchasePrice','계산 링크의 조건이 올바르지 않습니다. 금액과 기간을 다시 입력하세요.');
    if (!example && [...new Set(params.keys())].some(name => params.getAll(name).length>1)) return invalid();
    if (params.has('loan') && params.has('ltv')) return invalid();
    if (params.has('end') && params.has('years')) return invalid();
    for (const key of ['ltv','years']) {
        if (params.has(key) && !/^\d+(?:\.\d+)?$/.test(params.get(key))) return invalid();
    }
    const mapping = {price:'purchasePrice',loan:'loanAmount',rate:'hopeRate',normal:'normalRate',
        kids:'kids',term:'termOptions',sell:'sellPrice',basis:'basis'};
    for (const [name,id] of Object.entries(mapping)) {
        if (!params.has(name) || (example && example[name]===null)) continue;
        const raw=params.get(name);
        if (raw==='' && name==='normal') { $(id).value=''; continue; }
        if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(raw)) return invalid();
        const n=Number(raw.replaceAll(',',''));
        if (!Number.isFinite(n) || (!['rate','normal'].includes(name) && !Number.isSafeInteger(n))) return invalid();
        $(id).value = ['kids','term','rate','normal'].includes(name) ? String(n) : comma(n);
        if ($(id).value==='') return invalid();
    }
    if (params.has('start')) {
        if (!Number.isFinite(monthsOf(params.get('start')))) return invalid();
        $('startDate').value=params.get('start');
    }
    if (params.has('end')) {
        if (!Number.isFinite(monthsOf(params.get('end')))) return invalid();
        $('endDate').value=params.get('end');
    }
    else {
        const months=example ? example.months : Number(params.get('years'))*12;
        if (!(months>0 && months<=360 && Number.isInteger(months))) return invalid();
        $('endDate').value=asMonth(monthsOf($('startDate').value)+months);
    }
    if (params.has('ltv') && !params.has('loan')) {
        const step=Number(params.get('ltv'));
        if (!(step>=30 && step<=70)) return invalid();
        chooseLTV(step);
    }
    if (params.has('join') && Object.hasOwn(joinText,params.get('join'))) form.elements.join.value=params.get('join');
    $('extraBasis').open=!!$('basis').value;
    if (example) {
        currentCase=key;
        selectedLTV=[30,40,50,60,70].find(v=>Mortgage.amountAt(example.price,v)===example.loan);
    }
    calculate(key==='ltv' || params.get('view')==='ltv' ? 'ltv' : params.get('view')==='compare' ? 'compare' : null);
}

async function share() {
    const {input,join,start,end,view}=result;
    const {months,basis,normal,...fields}=input;
    const q=new URLSearchParams({...fields,join,start,end,view,normal:normal??''});
    if (basis!==null) q.set('basis',basis);
    const link=location.href.split(/[?#]/)[0]+'#calc='+q;
    try {
        await navigator.clipboard.writeText(link);
        $('copyStatus').textContent='입력 조건을 포함한 링크를 복사했습니다.';
    } catch {
        $('copyLink').hidden=false;
        $('copyLink').value=link;
        $('copyLink').select();
        $('copyStatus').textContent='선택된 링크를 복사해 주세요.';
    }
}

if (form) {
    const now=new Date();
    $('startDate').value=asMonth(now.getFullYear()*12+now.getMonth());
    form.addEventListener('input',e=>{
        const el=e.target;
        if (['purchasePrice','loanAmount','sellPrice','basis'].includes(el.id)) {
            const pasted = e.inputType==='insertFromPaste';
            const validGroups = /^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(el.value);
            const digits = !pasted || validGroups ? el.value.replaceAll(',','') : el.value;
            if (/^\d{1,9}$/.test(digits)) {
                const after=el.value.slice(el.selectionStart).replaceAll(',','').length;
                el.value=comma(Number(digits));
                let pos=el.value.length;
                for (let left=after; left>0 && pos>0;) if (el.value[--pos]!==',') left--;
                el.setSelectionRange(pos,pos);
            }
            if(el.id==='loanAmount') selectedLTV=null;
            if(el.id==='purchasePrice' && selectedLTV) {
                $('loanAmount').value=readMoney(el.id)>0 ? comma(Mortgage.amountAt(readMoney(el.id),selectedLTV)) : '';
            }
        }
        if(el.name==='join' && result) calculate(null,false);
        else refresh();
    });
    form.addEventListener('submit',e=>{e.preventDefault();calculate();});
    for(const btn of form.querySelectorAll('[data-ltv]')) btn.onclick=()=>chooseLTV(Number(btn.dataset.ltv));
    for(const btn of form.querySelectorAll('[data-rate]')) btn.onclick=()=>{$('hopeRate').value=btn.dataset.rate;refresh();};
    for(const btn of document.querySelectorAll('[data-view]')) btn.onclick=()=>display(btn.dataset.view);
    $('report').addEventListener('click',e=>{
        const btn=e.target.closest('[data-use]');
        if(btn) {chooseLTV(Number(btn.dataset.use));calculate('compare');}
    });
    $('share').onclick=share;
    refresh();
    restore(incoming);
    // 같은 페이지의 공유 주소를 붙여 넣을 때는 페이지 전체가 다시 로드되지 않는다.
    window.addEventListener('hashchange',()=>{
        if (!location.hash.startsWith('#calc=')) return;
        const shared = new URLSearchParams(location.hash.slice(6));
        history.replaceState(null,'',location.pathname);
        form.reset();
        $('startDate').value=asMonth(now.getFullYear()*12+now.getMonth());
        selectedLTV=currentCase=null;
        refresh();
        restore(shared);
    });
}
if ($('tableTabs')) generateAllTables();

function generateAllTables() {
    [70, 60, 50, 40, 30].forEach(step => {
        const el = document.getElementById(`content-${step}`);
        if(!el) return;
        let html = `<div class="full-table-container"><table class="table table-rate mb-0"><thead><tr><th>대출기간</th><th>0자녀</th><th>1자녀</th><th>2자녀+</th></tr></thead><tbody>`;
        for(let yr = 9; yr <= 30; yr++) {
            const cells = [0, 1, 2].map(kids => {
                const r = Mortgage.rateFor(step, kids, yr);
                return `<td class="${r===Mortgage.floors[kids]?'text-primary fw-bold':''}">${r}%</td>`;
            }).join('');
            html += `<tr><td><strong>${yr === 9 ? '1~9년' : yr + '년'}</strong></td>${cells}</tr>`;
        }
        html += `</tbody></table></div>`;
        el.innerHTML = html;
    });
}
