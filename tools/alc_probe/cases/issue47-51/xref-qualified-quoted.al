// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (issue #50): quoted and mixed segments
namespace KA;

table 50100 T
{
    fields { field(1; Id; Integer) { } }
}
codeunit 50101 X
{
    procedure Go()
    begin
    end;
}
page 50102 P
{
    PageType = CardPart;
    SourceTable = T;
}
codeunit 50110 U
{
    procedure G(): Integer
    var
        N: Integer;
        S: Text;
    begin
        N := Database::"KA"."T";
        N := Database::KA."T";
        N := Codeunit::"KA".X;
    end;
}
