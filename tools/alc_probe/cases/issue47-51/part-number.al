// expect: * accept
// source: recorded 2026-12-13, alc 18.0.41 (issue #51): a part source page by number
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
    layout { area(Content) { part("Sub"; 50102) { SubPageLink = Id = field(Id); } } }
}

table 50104 "T Next"
{
    fields { field(1; Id; Code[10]) { } }
}
