// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (ruling 2): a member call without parentheses after X::Name, plain and qualified
namespace KA;

table 50100 T
{
    fields { field(1; Id; Integer) { } }
}
codeunit 50110 U
{
    procedure G(): Integer
    var
        S: Text;
    begin
        S := Database::T.ToText;
        S := Database::KA.T.ToText;
    end;
}
