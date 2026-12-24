# Turns the 2026 workbook into JSON for the replay test and the in-app 2026 history.
import openpyxl,json,sys
f=sys.argv[1];v=openpyxl.load_workbook(f,data_only=True);w=openpyxl.load_workbook(f)
Y={'FFFFFF00','FF92D050'}
out=[]
for s in v.worksheets[2:]:
  ps=[]
  for r in range(5,95,5):
    js=' ; '.join(str(s.cell(q,10).value) for q in range(r+1,r+5) if s.cell(q,10).value)
    ps.append(dict(name=' '.join(s.cell(r,2).value.split()),pts=s.cell(r,11).value or 0,cost=s.cell(r,12).value or 0,cuts=s.cell(r+1,9).value or 0,mull=s.cell(r,10).value or 0,
      f=str(w[s.title].cell(r,11).value),notes=js,g=[dict(n=str(s.cell(q,7).value or '').strip(),fin=s.cell(q,8).value,rank=s.cell(q,6).value,mark=bool(s.cell(q,7).fill.fill_type and str(s.cell(q,7).fill.fgColor.rgb) in Y)) for q in range(r,r+5)]))
  out.append(dict(tab=s.title.strip(),players=ps))
json.dump(out,open(sys.argv[2],'w'))
