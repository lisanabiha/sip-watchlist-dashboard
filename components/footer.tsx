import { Shield, Mail, Phone, MapPin } from "lucide-react"

export function Footer() {
  return (
    <footer className="border-t border-border/50 bg-gradient-to-b from-card/30 to-card/50 backdrop-blur-xl mt-8">
      <div className="container mx-auto px-8 py-16">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-16 mb-12">
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-primary to-primary/70 flex items-center justify-center shadow-lg shadow-primary/20">
                <Shield className="h-6 w-6 text-white" />
              </div>
              <div>
                <span className="font-bold text-xl text-foreground">BPMB</span>
                <p className="text-xs text-muted-foreground">Watchlist System</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Enterprise Compliance Monitoring System for Bank Pembangunan Malaysia Berhad. Secure risk management and
              regulatory compliance platform.
            </p>
            <div className="px-4 py-2 rounded-lg bg-muted/20 border border-border/30 inline-block">
              <p className="text-xs font-semibold text-muted-foreground">BPMB Internal Use Only</p>
            </div>
          </div>

          <div className="space-y-6">
            <h3 className="font-semibold text-foreground text-lg">Contact Us</h3>
            <ul className="space-y-5 text-sm">
              <li className="flex items-start gap-3 text-muted-foreground">
                <MapPin className="h-5 w-5 text-primary mt-0.5 flex-shrink-0" />
                <div>
                  <p className="font-medium text-foreground mb-1">Plaza Conlay - Tower 1</p>
                  <p className="leading-relaxed">
                    Level 30, Menara Bank Pembangunan
                    <br />
                    Plaza Conlay, Jalan Conlay
                    <br />
                    50450 Kuala Lumpur
                    <br />
                    Wilayah Persekutuan Kuala Lumpur
                  </p>
                </div>
              </li>
              <li className="flex items-center gap-3 text-muted-foreground">
                <Phone className="h-5 w-5 text-primary flex-shrink-0" />
                <span>03-2611 3888</span>
              </li>
              <li className="flex items-start gap-3 text-muted-foreground">
                <Mail className="h-5 w-5 text-primary mt-0.5 flex-shrink-0" />
                <div>
                  <p className="mb-1">
                    <a href="mailto:mis@bpmb.com.my" className="hover:text-primary transition-colors">
                      mis@bpmb.com.my
                    </a>
                  </p>
                  <p className="text-xs">
                    <a href="mailto:m.faizan@bpmb.com.my" className="hover:text-primary transition-colors">
                      m.faizan@bpmb.com.my
                    </a>
                    <span className="text-muted-foreground/70"> (Ext: 3975)</span>
                  </p>
                  <p className="text-xs text-muted-foreground/70 mt-2">Built by GIT | MIS</p>
                </div>
              </li>
            </ul>
          </div>
        </div>

        <div className="border-t border-border/50 pt-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <p className="text-sm text-muted-foreground text-center md:text-left">
              &copy; {new Date().getFullYear()} Bank Pembangunan Malaysia Berhad. All rights reserved.
            </p>
            <p className="text-xs text-muted-foreground bg-muted/20 px-4 py-2 rounded-lg">BPMB Internal Use Only</p>
          </div>
        </div>
      </div>
    </footer>
  )
}
