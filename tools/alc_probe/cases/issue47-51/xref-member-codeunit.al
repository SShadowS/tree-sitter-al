// expect: * reject(AL0132)
// source: recorded 2026-12-13, alc 18.0.41 (ruling 2): a procedure of the codeunit after Codeunit::Name is no member of the Integer the reference is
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
        Codeunit::X.Go();
    end;
}
