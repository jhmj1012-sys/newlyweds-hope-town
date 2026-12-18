const {test} = require('node:test');
const assert = require('node:assert/strict');
const {loanPlan, evaluateLoan, validate, scenarios, cases, rateFor} = require('../finance.js');
const home = cases.home;
const at = patch => evaluateLoan({...home,...patch});

test('홈 10년 사례와 손익분기점 양쪽', () => {
    const r = at({});
    assert.equal(r.fee,4950);
    assert.equal(Math.round(r.hope.interest),3827);
    assert.equal(Math.round(r.normal.interest),11041);
    assert.equal(Math.round(r.delta),2264);
    assert.equal(Math.round(at({sell:70000}).delta),-1036);
    assert.ok(Math.abs(at({sell:r.threshold}).delta) < 1e-8);
    assert.ok(at({sell:r.threshold - 1}).delta > 0 && at({sell:r.threshold + 1}).delta < 0);
    assert.equal(at({sell:40000}).fee,0);
    assert.equal(at({sell:40000}).threshold,r.threshold);
});

test('원금·이자 합계는 별도 계산한 월 납부액과 잔액에 일치', () => {
    for (const term of [20,30]) for (const months of [1,12,13,119,120,term*12]) {
        const r = loanPlan(28000,1.6,term,months,12);
        const i = 0.016/12, n = (term-1)*12, k = Math.max(0,months-12);
        const payment = 28000*i/(1-(1+i)**(-n));
        const balance = payment*(1-(1+i)**(k-n))/i;
        assert.ok(Math.abs(balance-r.balance) < 1e-6);
        assert.ok(Math.abs(payment*k + Math.min(12,months)*28000*i - 28000 + balance - r.interest) < 1e-6);
    }
});

test('금리 0, 동일 이자, 비교 금리 미입력, 수동 정산 기준', () => {
    assert.equal(at({normal:0}).normal.payment,75);
    assert.equal(at({normal:0}).threshold,null);
    assert.equal(at({normal:0,rate:0}).savings,0);
    assert.equal(at({normal:null}).normal,null);
    assert.equal(at({basis:65000}).threshold,null);
    assert.equal(at({basis:65000}).fee,6600);
});

test('연차·정산표와 정산 예시 7건', () => {
    assert.equal(at({months:119}).share,35);
    assert.equal(at({months:120}).share,33);
    assert.equal(rateFor(66,2,12),22);
    assert.equal(rateFor(60,2,16),10);
    [4000,10200,6300,3000,4800,0,6400].forEach((v,i)=>{
        const r=evaluateLoan(cases['settle'+(i+1)]);
        assert.equal(r.fee,v);
        if(i===6) assert.equal(r.gain,10000);
    });
});

test('수기·링크 값, 기간, 한도 검증', () => {
    for (const patch of [{loan:31501},{loan:40001,price:70000},{loan:13499},{months:0},{months:241,term:20},{rate:NaN},{sell:-100},{kids:3},{term:10},{normal:Infinity}]) {
        assert.ok(validate({...home,...patch}),JSON.stringify(patch));
    }
    for(const x of Object.values(cases)) assert.equal(validate(x),null);
    assert.equal(validate({...home,months:240,term:20}),null);
    assert.equal(validate({...home,loan:31500}),null);
    assert.equal(validate({...home,loan:31499}),null);
    assert.equal(validate({...home,price:70000,loan:39999}),null);
    const rows=scenarios({...home,price:80000});
    assert.equal(rows.length,3);
    assert.deepEqual(rows.at(-1).steps,[50,60,70]);
    assert.equal(rows.at(-1).loan,40000);
});

// 기금 자료실 articleId=1168 (2021.04.05), 첨부 HWP의 1∼9년 행부터
// 30년 행까지, 열은 LTV 내림차순·자녀 수 오름차순의 정수 퍼센트 330개.
test('주택도시기금 정산표 원문 330칸 일치', () => {
    const values = [];
    for (let year=9;year<=30;year++) for(const step of [70,60,50,40,30]) {
        for (let kids=0;kids<=2;kids++) values.push(rateFor(step,kids,year));
    }
    assert.equal(require('node:crypto').createHash('sha256').update(Buffer.from(values)).digest('hex'),
        '746761bdd79357824a274a71d724c946494ec01f614cd7b9b9e437252aa3e00f');
    for (let year=1;year<9;year++) assert.equal(rateFor(70,0,year),50);
});

test('공개 분석 예시의 대상과 결론', () => {
    const point=evaluateLoan(cases.point);
    assert.equal(Math.round(point.threshold),53587);
    assert.equal(Math.round(evaluateLoan({...cases.point,months:120}).delta-point.delta),1088);
    const ratios=scenarios(cases.ltv);
    assert.equal(Math.round(ratios.at(-1).hope.interest-ratios[0].hope.interest),3737);
    assert.equal(ratios[0].fee,2000);
    assert.equal(ratios.at(-1).fee,2000);
    const rate=evaluateLoan(cases.rate);
    assert.equal(Math.round(rate.delta),-2119);
    assert.equal(Math.round(evaluateLoan({...cases.rate,normal:5.5}).delta),621);
    const term=evaluateLoan(cases.term).hope;
    const shorter=evaluateLoan({...cases.term,term:20}).hope;
    assert.equal(Math.round(term.balance-shorter.balance),4862);
    assert.equal(Math.round(term.interest-shorter.interest),338);
    const invest=evaluateLoan(cases.invest);
    assert.equal(Math.round((invest.normal.payment-invest.hope.payment)*10000),412544);
});
