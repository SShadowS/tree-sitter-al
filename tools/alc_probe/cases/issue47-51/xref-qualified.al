// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (issues #48/#50): every object-type prefix takes a namespace-qualified name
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
        N := Database::KA.T;
        N := Codeunit::KA.X;
        N := Page::KA.P;
        Codeunit.Run(Codeunit::KA.X);
        if N in [Database::KA.T, 18] then
            exit(Database::KA.T);
        case N of
            Database::KA.T:
                exit(1);
        end;
    end;
}
