'use strict';
// 금액은 만원, 금리는 연 %, 보유 기간은 정수 개월. 표시할 때만 반올림한다.
const Mortgage = (() => {
    const base = {70:[50,40,30], 60:[45,35,25], 50:[40,30,20], 40:[35,25,15], 30:[30,20,10]};
    const floors = [20,15,10];
    const steps = [30,40,50,60,70];
    const amountAt = (price, step) => Math.min(40000, Math.floor(price * step / 100));

    function rateFor(ltv, kids, years) {
        const low = Math.floor(ltv/10)*10;
        const floor = floors[kids];
        function column(step) {
            const rate = base[step][kids] - 2*Math.max(0, years-9);
            return rate < floor + 2 ? floor : rate;
        }
        if (ltv === low) return column(low);
        return column(low) + (column(low+10)-column(low)) * (ltv-low)/10;
    }

    function validate({price, loan, rate, term, kids, months, sell, basis, normal}) {
        const amount = n => Number.isSafeInteger(n) && n > 0 && n <= 99999999;
        const validRate = n => Number.isFinite(n) && n >= 0 && n <= 100;
        if (!amount(price) || price < 10) return ['purchasePrice','분양가를 만원 단위의 정수로 입력하세요.'];
        if (![0,1,2].includes(kids)) return ['kids','정산 시점의 자녀 수를 선택하세요.'];
        if (!amount(loan)) return ['loanAmount','대출 금액을 입력하거나 대출 비율을 선택하세요.'];
        if (loan > amountAt(price,70)) return ['loanAmount','분양가의 70%와 4억 원 중 작은 금액까지 계산할 수 있어요.'];
        if (loan < Math.floor(price*30/100)) return ['loanAmount','이 비교는 분양가의 30% 이상인 대출을 기준으로 합니다.'];
        if (!validRate(rate)) return ['hopeRate','모기지 금리를 0~100% 범위에서 입력하세요.'];
        if (![20,30].includes(term)) return ['termOptions','만기는 20년 또는 30년으로 선택하세요.'];
        if (!Number.isInteger(months) || months < 1) return ['endDate','입주 월보다 뒤의 매도 월을 선택하세요.'];
        if (months > term*12) return ['endDate','만기 이후의 매도가는 만기 시점 정산에 쓸 수 없어요. 만기 이내로 설정하세요.'];
        if (!amount(sell)) return ['sellPrice','예상 매도가를 만원 단위의 양의 정수로 입력하세요.'];
        if (basis !== null && !amount(basis)) return ['basis','정산 기준가를 만원 단위로 입력하거나 비워 두세요.'];
        if (normal !== null && !validRate(normal)) return ['normalRate','일반 주담대 금리를 0~100% 범위에서 입력하거나 비워 두세요.'];
        return null;
    }

    function loanPlan(principal, rate, term, months, grace) {
        const i = rate / 1200, count = term*12 - grace;
        const payment = i === 0 ? principal/count : principal*i / -Math.expm1(-count*Math.log1p(i));
        let balance = principal, interest = 0;
        for (let m=1; m<=Math.min(months,term*12); m++) {
            const due = balance*i;
            interest += due;
            if (m>grace) balance -= payment-due;
        }
        return {interest, payment, first:grace ? principal*i : payment, balance:months>=term*12 ? 0 : Math.max(0,balance)};
    }

    function evaluateLoan(input) {
        const {price,loan,rate,term,kids,months,sell,basis,normal} = input;
        const hope = loanPlan(loan,rate,term,months,12);
        const other = normal === null ? null : loanPlan(loan,normal,30,months,0);
        const ltv = loan*100/price;
        // 버튼으로 고른 금액을 만원 단위로 내림한 경우 원래 구간을 유지한다.
        const step = steps.find(s => price*s <= 40000*100 && amountAt(price,s)===loan);
        const bracket = step ?? Math.floor(ltv);
        const share = rateFor(bracket,kids,Math.floor(months/12));
        const fee = Math.max(0,(basis ?? sell)-price)*share/100;
        const savings = other ? other.interest-hope.interest : null;
        // 별도 정산 기준가가 고정되면 매도가에 따른 교차점은 정의되지 않는다.
        const threshold = basis === null && savings > 0 ? price + savings*100/share : null;
        return {hope, normal:other, share, fee, savings, threshold, bracket, ltv,
            gain:sell-price, delta:other ? savings-fee : null};
    }

    function scenarios(input) {
        const rows = [];
        for (const step of steps) {
            const loan = amountAt(input.price, step);
            if (rows.at(-1)?.loan === loan) rows.at(-1).steps.push(step);
            else rows.push({loan, steps:[step], ...evaluateLoan({...input,loan})});
        }
        return rows;
    }

    // 글과 계산기가 공유하는 공개 사례. 개인이 입력한 값을 여기에 보관하지 않는다.
    const sample = {price:40000,loan:28000,rate:1.6,normal:4.5,kids:0,term:30,months:120,sell:60000,basis:null};
    const cases = {
        home:{...sample,price:45000,loan:27000,kids:1,article:'index',title:'10년 뒤 6억 원에 판다면'},
        point:{...sample,months:108,article:'breakeven',title:'보유 9년과 10년'},
        ltv:{...sample,kids:2,months:240,article:'ltv-strategy',title:'정산 비율이 같아지는 20년 차'},
        rate:{...sample,article:'compare-rate',title:'일반 주담대 금리 바꾸기'},
        term:{...sample,article:'term-20-vs-30',title:'20년과 30년 만기'},
        invest:{...sample,article:'invest-difference',title:'월 상환액의 차이'}
    };
    [
        {months:76,sell:50000},{months:146,sell:70000},
        {price:70000,loan:40000,sell:90000},
        {price:50000,loan:30000,kids:2,months:192,sell:80000},
        {months:96,sell:52000},{months:72,sell:37000,kids:0},
        {months:72,sell:50000,basis:56000}
    ].forEach((row,i)=>{
        cases['settle'+(i+1)] = {...sample,kids:1,...row,article:'settlement-examples',title:'정산금 예시 '+(i+1)};
    });
    return {floors,rateFor,amountAt,loanPlan,evaluateLoan,scenarios,validate,cases};
})();
if (typeof module !== 'undefined') module.exports = Mortgage;
