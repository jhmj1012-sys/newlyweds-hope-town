"""Independently check published examples (Python + beautifulsoup4)."""
from pathlib import Path
import re
from bs4 import BeautifulSoup

ROOT=Path(__file__).resolve().parents[1]
def tables(name):
    doc=BeautifulSoup((ROOT/(name+'.html')).read_text(encoding='utf-8'),'html.parser')
    return [[[v.get_text(' ',strip=True) for v in row.select('td,th')] for row in table.select('tbody tr')]
            for table in doc.select('table')]

def amount(text):
    sign=-1 if text.startswith('−') else 1
    text=text.replace('−','').replace('+','').replace(',','').replace(' ','').replace('만','')
    a,_,b=text.rpartition('억')
    return sign*(int(a or 0)*10000+int(b or 0))

# Closed form outstanding balance, instead of the site's month-by-month method.
def loan(years, principal=28000, rate=1.6, term=30, grace=1):
    i=rate/1200
    n=(term-grace)*12
    k=(years-grace)*12
    payment=principal*i/(1-(1+i)**(-n))
    balance=payment*(1-(1+i)**(k-n))/i
    interest=grace*principal*rate/100+k*payment-(principal-balance)
    return interest,balance,payment

def saving(years, principal=28000, rate=1.6, normal=4.5):
    return loan(years,principal,normal,30,0)[0]-loan(years,principal,rate)[0]

def share(years, kids, step=70):
    minimum=[20,15,10][kids]
    pct=15+step/2-10*kids-2*max(0,years-9)
    return (minimum if pct<=minimum+1 else pct)/100

def invested(years, rate):
    gain = 0
    for month in range(years*12):
        diff=loan(1,rate=4.5,grace=0)[2]-(28000*.016/12 if month<12 else loan(1)[2])
        gain += diff*((1+rate/100)**((years*12-1-month)/12)-1)
    return gain

checked=0
def verify(value,display,precision=0):
    global checked
    assert abs(value-display) <= .500001*10**(-precision),(value,display,checked)
    checked+=1

be=tables('breakeven')
for y,*values in be[0]:
    years=int(y[:-1])
    expected=[loan(years)[0],loan(years,rate=4.5,grace=0)[0],saving(years)]
    for a,b in zip(expected,values): verify(a,amount(b))
for y,*values in be[1]:
    years=int(y[:-1])
    for kid,cell in enumerate(values):
        pct,increase,cagr=map(float,re.findall(r'([\d.]+)%',cell))
        verify(share(years,kid)*100,pct)
        change=saving(years)/40000/share(years,kid)
        verify(change*100,increase,1)
        verify(((1+change)**(1/years)-1)*100,cagr,2)
for i,row in enumerate(be[3]):
    years=[10,20][i%2]
    gain=40000*((1+(2+i//2)/100)**years-1)
    for kid,v in enumerate(row[-3:]): verify(saving(years)-gain*share(years,kid),amount(v))
for label,*row in be[4]:
    a,b=map(float,re.findall(r'([\d.]+)%',label))
    for kid,v in enumerate(row):
        change=saving(10,rate=a,normal=b)/40000/share(10,kid)
        verify(((1+change)**.1-1)*100,float(v.split()[-1][:-1]),2)

for year,table in zip([5,10,20],tables('ltv-strategy')[2:5]):
    for label,*cells in table:
        step=int(label[:-1])
        for gain,cell in zip([8000,20000,40000],cells):
            for kid,v in enumerate(cell.split('/')):
                verify(saving(year,step*400)-gain*share(year,kid,step),amount(v.strip()))

rates=tables('compare-rate')
for kid in range(2):
    for i,row in enumerate(rates[1+kid]):
        gain=40000*((1+(2+i)/100)**10-1)
        for j,v in enumerate(row[1:]):
            verify(saving(10,normal=3+j*.5)-gain*share(10,kid),amount(v))
for i,row in enumerate(rates[3]):
    year=[5,10,15][i//3]
    for j,v in enumerate(row[-6:]):
        change=saving(year,normal=3+.5*j)/40000/share(year,i%3)
        verify(((1+change)**(1/year)-1)*100,float(v[:-1]),1)

for y,*row in tables('term-20-vs-30')[2]:
    year=int(y[:-1])
    a,b,_=loan(year,term=20)
    c,d,_=loan(year)
    for v,s in zip([a,b,c,d,c-a,d-b],row): verify(v,amount(s))

invest=tables('invest-difference')
for y,table in zip([10,20],invest[3:5]):
    for rate,profit,*values in table:
        extra=invested(y,int(rate[0]))
        verify(extra,amount(profit))
        for kid,v in zip([0,1,2] if y==10 else [0,2],values):
            verify(saving(y)+extra-(20000 if y==10 else 40000)*share(y,kid),amount(v))
for i,row in enumerate(invest[5]):
    y=[5,10,20][i//3]
    for rate,v in zip([0,3,5],row[-3:]):
        change=(saving(y)+invested(y,rate))/40000/share(y,i%3)
        pct,cagr=map(float,re.findall(r'([\d.]+)%',v))
        verify(change*100,pct,1)
        verify(((1+change)**(1/y)-1)*100,cagr,2)
print(checked,'published table values matched independent calculations')
