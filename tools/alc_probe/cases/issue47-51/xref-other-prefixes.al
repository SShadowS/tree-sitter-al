// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (issue #48): Report::, XmlPort:: and Query:: take a namespace-qualified name
namespace KA;

table 50100 T
{
    fields { field(1; Id; Integer) { } }
}
report 50103 R
{
    ProcessingOnly = true;
    dataset { dataitem(D; T) { } }
}
xmlport 50104 XP
{
    schema { textelement(Root) { } }
}
query 50105 Q
{
    elements { dataitem(D; T) { column(Id; Id) { } } }
}
codeunit 50110 U
{
    procedure G(): Integer
    var
        N: Integer;
    begin
        N := Report::KA.R;
        N := XmlPort::KA.XP;
        N := Query::KA.Q;
    end;
}
