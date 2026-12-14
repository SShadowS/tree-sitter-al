// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (ruling 6): other object-name sites take a namespace-qualified name (SourceTable, TableNo, RunObject, Record / Enum types)
namespace KA;

enum 50105 E
{
    value(0; A) { }
}
table 50100 T
{
    fields
    {
        field(1; Id; Integer) { TableRelation = KA.T; }
        field(2; Kind; Enum KA.E) { }
    }
}
page 50102 P
{
    PageType = Card;
    SourceTable = KA.T;
    actions { area(Processing) { action(A) { RunObject = page KA.P; } } }
}
codeunit 50110 U
{
    TableNo = KA.T;

    trigger OnRun()
    var
        R2: Record KA."T";
    begin
        R2.Init();
    end;
}
