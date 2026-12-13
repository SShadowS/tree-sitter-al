// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (issue #49): a namespace-qualified part source page
namespace KA;

table 50100 T
{
    fields { field(1; Id; Integer) { } }
}
page 50102 P
{
    PageType = CardPart;
    SourceTable = T;
}
page 50103 Host
{
    SourceTable = T;
    layout { area(Content) { part(Sub; KA.P) { } part(Sub2; "KA"."P") { } } }
}
